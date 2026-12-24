import { mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  type ConfigChange as CoreConfigChange,
  checkUrl,
  configFileName,
  createProject,
  defaultSettings,
  type EnvironmentVariables,
  lastResultsOf,
  listRuns as listStoredRuns,
  ProbeviaError,
  readConfig,
  readSecretStatus,
  readOverview as readStoredOverview,
  safeFileName,
  surveyTests,
  updateConfig,
} from "@probevia/core";
import { toEngineMessage } from "@probevia/messages";
import {
  type ConfigChange,
  EngineError,
  type ParamsOf,
  type ProjectOverview,
  type ProjectSettings,
  type ProjectSummary,
  type RunPage,
  type TestList,
} from "@probevia/protocol";
import type { Browser, ProjectConfig } from "@probevia/schema";
import { toProblem } from "./failures.js";
import { readMcp } from "./mcp.js";

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

export const configOf = (path: string) => join(path, configFileName);

export function resultsDirOf(path: string, config: ProjectConfig): string {
  const { resultsDir } = { ...defaultSettings, ...config.settings };
  return resolve(path, resultsDir);
}

function firstUrl(config: ProjectConfig) {
  const environments = config.environments ?? {};
  const environment =
    environments[config.defaultEnv ?? Object.keys(environments)[0] ?? ""];
  const targets = { ...config.targets, ...environment?.targets };
  const [target] = Object.keys(targets);
  return target === undefined
    ? undefined
    : { target, url: targets[target]?.baseUrl };
}

export const resultsDirIn = async (path: string) =>
  resultsDirOf(path, await readConfig(configOf(path)));

export async function listRuns({
  path,
  limit,
  offset,
  ...filters
}: ParamsOf<"project.runs">): Promise<RunPage> {
  const page = await listStoredRuns(await resultsDirIn(path), filters, {
    limit,
    ...(offset === undefined ? {} : { offset }),
  });
  return {
    ...page,
    runs: page.runs.map(({ dir, ...run }) => ({
      ...run,
      reportFile: join(dir, "report.html"),
    })),
  };
}

export async function readOverview({
  path,
  from,
}: ParamsOf<"project.overview">): Promise<ProjectOverview> {
  const {
    tests,
    runs: _runs,
    ...overview
  } = await readStoredOverview(path, await resultsDirIn(path), new Date(from));
  return {
    ...overview,
    failing: tests.flatMap(({ file, name, lastFailure }) => {
      if (!lastFailure) return [];
      const { error, ...place } = lastFailure;
      return [
        {
          file,
          name,
          ...place,
          ...(error === undefined ? {} : { error: toEngineMessage(error) }),
        },
      ];
    }),
    flaky: tests
      .filter(({ flaky }) => flaky)
      .map(({ file, name, runs, failures }) => ({
        file,
        name,
        runs,
        failures,
      })),
  };
}

export async function listTests(
  path: string,
  defaultBrowser: Browser,
): Promise<TestList> {
  const config = await readConfig(configOf(path));
  const { tests, problems } = await surveyTests(path);
  const last = await lastResultsOf(resultsDirOf(path, config), tests);
  const browser = config.settings?.browser ?? defaultBrowser;
  return {
    tests: tests.map((surveyed) => {
      const { namedInCode: _namedInCode, ...test } = surveyed;
      const result = last.get(surveyed);
      return {
        ...test,
        browsers: test.browsers ?? [browser],
        ...(result
          ? {
              lastResult: {
                status: result.status,
                startedAt: result.startedAt,
              },
            }
          : {}),
      };
    }),
    problems: problems.map(toProblem),
  };
}

export async function summarize(
  path: string,
  defaultBrowser: Browser,
): Promise<ProjectSummary> {
  const nothing = { path, problems: [], environments: [], testCount: 0 };
  if (!(await exists(path))) return { ...nothing, state: "missing" };
  if (!(await exists(configOf(path)))) return { ...nothing, state: "noConfig" };
  let config: ProjectConfig;
  try {
    config = await readConfig(configOf(path));
  } catch (error) {
    if (!(error instanceof ProbeviaError)) throw error;
    const problems = error.diagnostics.map(toProblem);
    return { ...nothing, state: "invalid", problems };
  }
  const [{ tests }, { runs }] = await Promise.all([
    surveyTests(path),
    listRuns({ path, limit: 1 }),
  ]);
  const [lastRun] = runs;
  const environments = Object.keys(config.environments ?? {});
  const defaultEnvironment = config.defaultEnv ?? environments[0];
  const url = firstUrl(config)?.url;
  return {
    path,
    state: "ready",
    problems: [],
    name: config.name,
    browser: config.settings?.browser ?? defaultBrowser,
    usesDefaultBrowser: config.settings?.browser === undefined,
    ...(url === undefined ? {} : { url }),
    environments,
    ...(defaultEnvironment === undefined ? {} : { defaultEnvironment }),
    testCount: tests.length,
    ...(lastRun ? { lastRun } : {}),
  };
}

const urlsOf = (targets: ProjectConfig["targets"] = {}) =>
  Object.fromEntries(
    Object.entries(targets).map(([name, { baseUrl }]) => [name, baseUrl]),
  );

export async function readSettings(
  path: string,
  processEnv: EnvironmentVariables,
  defaultBrowser: Browser,
  cli: readonly string[],
): Promise<ProjectSettings> {
  const config = await readConfig(configOf(path));
  const { environments = {}, defaultEnv } = config;
  const names = Object.keys(environments);
  const browser = config.settings?.browser;
  const { timeout, retries, network, resultsDir } = {
    ...defaultSettings,
    ...config.settings,
  };
  return {
    name: config.name,
    targets: Object.entries(urlsOf(config.targets)).map(([name, baseUrl]) => ({
      name,
      baseUrl,
    })),
    environments: Object.entries(environments).map(([name, environment]) => ({
      name,
      targets: urlsOf(environment.targets),
      variables: environment.variables ?? {},
    })),
    ...(defaultEnv === undefined ? {} : { defaultEnvironment: defaultEnv }),
    ...(browser === undefined ? {} : { browser }),
    defaultBrowser,
    timeout,
    retries,
    capture: { ...defaultSettings.capture, ...config.settings?.capture },
    network,
    resultsDir,
    mcp: await readMcp(path, config, processEnv, cli),
    secrets: await readSecretStatus(
      path,
      names.length > 0 ? names : [""],
      processEnv,
    ),
  };
}

function checkUrls(value: unknown): void {
  if (value === null || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (key === "baseUrl" && typeof item === "string") checkOneUrl(item);
    else checkUrls(item);
  }
}

function checkOneUrl(url: string): void {
  const problem = url.includes("${") ? undefined : checkUrl(url);
  if (problem !== undefined) throw new ProbeviaError({ message: problem });
}

export async function changeSettings(
  path: string,
  changes: readonly ConfigChange[],
): Promise<void> {
  for (const change of changes) {
    checkUrls({ [change.path.at(-1) as string]: change.value });
  }
  await updateConfig(configOf(path), changes as readonly CoreConfigChange[]);
}

export async function changeUrl(path: string, url: string): Promise<void> {
  const config = await readConfig(configOf(path));
  const { target = "web", url: current } = firstUrl(config) ?? {};
  const places = [
    { path: ["targets"] as const, targets: config.targets },
    ...Object.entries(config.environments ?? {}).map(([name, environment]) => ({
      path: ["environments", name, "targets"] as const,
      targets: environment.targets,
    })),
  ].filter(({ targets }) => targets?.[target]?.baseUrl === current);
  const used = places.length > 0 ? places : [{ path: ["targets"] as const }];
  await changeSettings(
    path,
    used.map((place) => ({
      path: [...place.path, target, "baseUrl"] as ConfigChange["path"],
      value: url,
    })),
  );
}

export async function create(
  params: ParamsOf<"project.create">,
  defaultBrowser: Browser,
): Promise<ProjectSummary> {
  const { location, name, ...rest } = params;
  const dir = join(location, safeFileName(name.trim()));
  if (await exists(configOf(dir))) {
    throw new EngineError("projectExists", dir);
  }
  await mkdir(dir, { recursive: true });
  await createProject({ dir, name, ...rest });
  return summarize(dir, defaultBrowser);
}
