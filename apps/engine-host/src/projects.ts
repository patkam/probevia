import { mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  type ConfigChange as CoreConfigChange,
  checkUrl,
  configFileName,
  createProject,
  defaultSettings,
  type EnvironmentVariables,
  lastResults,
  listRunIds,
  ProbeviaError,
  readConfig,
  readResults,
  readSecretStatus,
  safeFileName,
  surveyTests,
  updateConfig,
} from "@probevia/core";
import {
  type ConfigChange,
  EngineError,
  type ParamsOf,
  type ProjectSettings,
  type ProjectSummary,
  type RunSummary,
  type TestList,
} from "@probevia/protocol";
import type { Browser, ProjectConfig } from "@probevia/schema";
import { toProblem } from "./failures.js";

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

export async function listRuns(
  path: string,
  limit: number,
): Promise<RunSummary[]> {
  const resultsDir = resultsDirOf(path, await readConfig(configOf(path)));
  const ids = await listRunIds(resultsDir);
  const runs = await Promise.all(
    ids.slice(0, limit).map(async (id): Promise<RunSummary[]> => {
      const results = await readResults(resultsDir, id).catch(() => undefined);
      if (!results) return [];
      const { tests, environment, startedAt, durationMs, status } = results;
      const passed = tests.filter((test) => test.status === "passed").length;
      return [
        {
          id,
          startedAt,
          durationMs,
          status,
          stopped: results.stopped ?? false,
          ...(environment === undefined ? {} : { environment }),
          passed,
          failed: tests.length - passed,
          tests: [...new Set(tests.map(({ name }) => name))],
          reportFile: join(resultsDir, id, "report.html"),
        },
      ];
    }),
  );
  return runs.flat();
}

export async function listTests(
  path: string,
  defaultBrowser: Browser,
): Promise<TestList> {
  const config = await readConfig(configOf(path));
  const { tests, problems } = await surveyTests(path);
  const last = await lastResults(resultsDirOf(path, config), tests);
  const browser = config.settings?.browser ?? defaultBrowser;
  return {
    tests: tests.map((test) => {
      const result = last(test.file, test.name);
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
  const [{ tests }, [lastRun]] = await Promise.all([
    surveyTests(path),
    listRuns(path, 1),
  ]);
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
