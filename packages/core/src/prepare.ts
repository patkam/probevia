import type { Browser, Settings, Step } from "@probevia/schema";
import { loadProject, type ProjectContext } from "./config.js";
import { type Diagnostic, mergeCallers, ProbeviaError } from "./diagnostics.js";
import { discoverTests } from "./discover.js";
import { expandSteps, type StepOrigin } from "./expand.js";
import { type FlowLibrary, loadFlows } from "./flows.js";
import { findKeptSession, type KeptSession } from "./kept-session.js";
import { didYouMean } from "./suggest.js";
import { type LoadedTest, loadTest } from "./test-loader.js";
import { type EnvironmentVariables, interpolate, toText } from "./variables.js";

const absoluteUrl = /^[a-z][a-z\d+.-]*:/i;

export interface PrepareOptions {
  cwd: string;
  path?: string;
  configPath?: string;
  envName?: string;
  tags?: readonly string[];
  grep?: string;
  overrides?: Settings;
  processEnv?: EnvironmentVariables;
}

export interface PreparedTest {
  file: string;
  name: string;
  tags: string[];
  browser: Browser;
  baseUrl?: string;
  steps: Step[];
  positions: StepOrigin[];
  keptSession?: KeptSession;
}

export interface PreparedRun {
  project: ProjectContext;
  tests: PreparedTest[];
  found: number;
  selected: number;
  excludedByEnvironment: number;
}

function matches(loaded: LoadedTest, options: PrepareOptions): boolean {
  const { tags = [], grep } = options;
  const { test } = loaded;
  const tagged =
    tags.length === 0 || tags.some((tag) => test.tags?.includes(tag));
  const named =
    grep === undefined || test.name.toLowerCase().includes(grep.toLowerCase());
  return tagged && named;
}

function chooseTarget(
  loaded: LoadedTest,
  project: ProjectContext,
): { baseUrl?: string; diagnostics: Diagnostic[] } {
  const { source, test } = loaded;
  const { targets } = project.config;
  const names = Object.keys(targets);
  if (test.target !== undefined) {
    const target = Object.hasOwn(targets, test.target)
      ? targets[test.target]
      : undefined;
    if (target) return { baseUrl: target.baseUrl, diagnostics: [] };
    const listed = names.length > 0 ? names.join(", ") : "ยังไม่มี";
    return {
      diagnostics: [
        source.at(
          ["target"],
          `ไม่มีเว็บเป้าหมาย "${test.target}"${didYouMean(test.target, names)} ที่มีคือ ${listed}`,
        ),
      ],
    };
  }
  const only = names.length === 1 ? targets[names[0] as string] : undefined;
  return { ...(only ? { baseUrl: only.baseUrl } : {}), diagnostics: [] };
}

function prepareTest(
  loaded: LoadedTest,
  project: ProjectContext,
  library: FlowLibrary,
  browsers: readonly Browser[],
): { tests: PreparedTest[]; diagnostics: Diagnostic[] } {
  const { file, source, test } = loaded;
  const { config, env, secrets } = project;
  const own = interpolate(
    toText(test.variables),
    { variables: config.variables, env, secrets },
    source,
    ["variables"],
  );
  const { baseUrl, diagnostics: targetDiagnostics } = chooseTarget(
    loaded,
    project,
  );
  const needsFullUrl = baseUrl === undefined && targetDiagnostics.length === 0;
  const expanded = expandSteps(source, test.steps, {
    library,
    variables: { ...config.variables, ...own.value },
    env,
    secrets,
    checkStep: (step) =>
      needsFullUrl && "goto" in step && !absoluteUrl.test(step.goto)
        ? {
            path: ["goto"],
            message: "ไม่รู้ว่าเป็นเว็บไหน ใส่ target ใน test หรือใช้ URL เต็ม",
          }
        : undefined,
  });
  const keptSession = findKeptSession(
    expanded.steps,
    library,
    config.settings.keepSession,
    baseUrl,
  );
  return {
    tests: browsers.map((browser) => ({
      file,
      name: test.name,
      tags: test.tags ?? [],
      browser,
      ...(baseUrl ? { baseUrl } : {}),
      steps: expanded.steps.map(({ step }) => step),
      positions: expanded.steps.map(({ origin }) => origin),
      ...(keptSession ? { keptSession } : {}),
    })),
    diagnostics: [
      ...own.diagnostics,
      ...expanded.diagnostics,
      ...targetDiagnostics,
    ],
  };
}

async function loadAll(files: readonly string[]): Promise<LoadedTest[]> {
  const results = await Promise.allSettled(files.map(loadTest));
  const diagnostics: Diagnostic[] = [];
  const loaded: LoadedTest[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") {
      loaded.push(result.value);
    } else if (result.reason instanceof ProbeviaError) {
      diagnostics.push(...result.reason.diagnostics);
    } else {
      throw result.reason;
    }
  }
  if (diagnostics.length > 0) throw new ProbeviaError(diagnostics);
  return loaded;
}

function checkKeepSession(
  { config }: ProjectContext,
  library: FlowLibrary,
): void {
  const names = [...library.keys()];
  const listed = config.settings.keepSession || [];
  const unknown = listed.filter((name) => !library.has(name));
  if (unknown.length === 0) return;
  throw new ProbeviaError(
    unknown.map((name) => ({
      ...(config.file === undefined ? {} : { file: config.file }),
      message: `keepSession: ไม่มี reusable steps "${name}"${didYouMean(name, names)}`,
    })),
  );
}

export async function prepareRun(
  options: PrepareOptions,
): Promise<PreparedRun> {
  const project = await loadProject(options);
  const { config } = project;
  const files = await discoverTests(options.cwd, config.root, options.path);
  const loaded = await loadAll(files);
  const selected = loaded.filter((test) => matches(test, options));
  const included = selected.filter(
    ({ test }) =>
      !test.env ||
      (config.envName !== undefined && test.env.includes(config.envName)),
  );
  const library = await loadFlows(config.root);
  checkKeepSession(project, library);
  const forced = options.overrides?.browser;
  const prepared = included.map((loadedTest) =>
    prepareTest(
      loadedTest,
      project,
      library,
      forced
        ? [forced]
        : (loadedTest.test.browsers ?? [config.settings.browser]),
    ),
  );
  const diagnostics = mergeCallers(
    prepared.flatMap((result) => result.diagnostics),
  );
  if (diagnostics.length > 0) throw new ProbeviaError(diagnostics);
  return {
    project,
    tests: prepared.flatMap((result) => result.tests),
    found: loaded.length,
    selected: included.length,
    excludedByEnvironment: selected.length - included.length,
  };
}
