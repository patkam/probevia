import {
  type Browser,
  type DataSource,
  isEnabled,
  type Settings,
  type Step,
  stepNameOf,
  type TestFile,
} from "@probevia/schema";
import { CallSource } from "./call-site.js";
import {
  loadProject,
  type MockviaTokens,
  type ProjectContext,
} from "./config.js";
import {
  type DataRow,
  type DataTable,
  type RowPlace,
  readDataTable,
  toDataSource,
} from "./data-table.js";
import type { ProbeBody } from "./define-test.js";
import {
  type Diagnostic,
  type FilePosition,
  mergeCallers,
  ProbeviaError,
} from "./diagnostics.js";
import { discoverTests } from "./discover.js";
import {
  type ExpandedStep,
  type ExpandOptions,
  expandSteps,
  type StepOrigin,
} from "./expand.js";
import { type FlowLibrary, loadFlows } from "./flows.js";
import { findKeptSession, type KeptSession } from "./kept-session.js";
import { loadPools, type PoolLibrary } from "./pool-files.js";
import { poolsInCode } from "./pools-used.js";
import { looksSecret, type SecretRegistry } from "./secrets.js";
import type { Source } from "./source.js";
import { didYouMean } from "./suggest.js";
import {
  checkStep,
  type LoadedTest,
  loadTests,
  type StepField,
} from "./test-loader.js";
import {
  type EnvironmentVariables,
  type Interpolation,
  interpolate,
  toText,
} from "./variables.js";

const absoluteUrl = /^[a-z][a-z\d+.-]*:/i;

export interface PrepareOptions {
  cwd: string;
  path?: string;
  paths?: readonly string[];
  configPath?: string;
  envName?: string;
  tags?: readonly string[];
  grep?: string;
  browsers?: readonly Browser[];
  overrides?: Settings;
  defaultBrowser?: Browser;
  processEnv?: EnvironmentVariables;
  secrets?: SecretRegistry;
  mockviaTokens?: MockviaTokens;
}

export interface ExpandedCall {
  steps: ExpandedStep[];
  keptSession?: KeptSession;
}

export interface PreparedScript {
  body: ProbeBody;
  variables: Readonly<Record<string, string>>;
  expand(step: Step, position: FilePosition): ExpandedCall;
}

export type StepCompletion = Required<Pick<ExpandedStep, "complete" | "pools">>;

export interface PreparedPart {
  steps: Step[];
  positions: StepOrigin[];
  completions: ReadonlyMap<number, StepCompletion>;
  keptSession?: KeptSession;
  script?: PreparedScript;
  fileSteps?: number[];
  fileStepCount?: number;
  revise?(step: Step, fileStep: number): ExpandedStep[];
}

export interface PreparedTest extends PreparedPart {
  file: string;
  name: string;
  tags: string[];
  browser: Browser;
  row?: RowPlace;
  baseUrl?: string;
  mockvia?: { resetState: boolean };
  pools: string[];
  beforeEach: PreparedPart[];
  afterEach: PreparedPart[];
}

export interface PreparedRun {
  project: ProjectContext;
  tests: PreparedTest[];
  pools: PoolLibrary;
  found: number;
  selected: number;
  excludedByEnvironment: number;
  partial?: boolean;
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

function chooseMockvia(
  { mockvia: own }: TestFile,
  { config: { mockvia } }: ProjectContext,
): PreparedTest["mockvia"] {
  if (!mockvia || own === "off") return undefined;
  return { resetState: own?.resetState ?? mockvia.resetState };
}

const placeOf = ({ values: _, ...place }: DataRow): RowPlace => place;

function readRow(
  row: DataRow | undefined,
  variables: Readonly<Record<string, string>>,
  { env, secrets }: ProjectContext,
): Pick<Interpolation<Record<string, string>>, "value" | "diagnostics"> {
  if (!row) return { value: {}, diagnostics: [] };
  const { file, line, values } = row;
  const source = new CallSource({ file, line, column: 1 });
  const read = interpolate(
    { ...values },
    { variables, env, secrets },
    source,
    [],
  );
  for (const [name, value] of Object.entries(read.value)) {
    if (looksSecret(name)) secrets.add(name, value);
  }
  return read;
}

type ReadTable = (data: DataSource) => Promise<DataTable>;

function tableReader(root: string): ReadTable {
  const tables = new Map<string, Promise<DataTable>>();
  return (data) => {
    const key = JSON.stringify([data.file, data.sheet]);
    const table = tables.get(key) ?? readDataTable(root, data);
    tables.set(key, table);
    return table;
  };
}

async function rowsOf(
  { source, test: { data } }: LoadedTest,
  readTable: ReadTable,
): Promise<{ rows: (DataRow | undefined)[]; diagnostics: Diagnostic[] }> {
  if (data === undefined) return { rows: [undefined], diagnostics: [] };
  try {
    const { rows } = await readTable(toDataSource(data));
    if (rows.length > 0) return { rows, diagnostics: [] };
    const message = "ไฟล์ข้อมูลทดสอบมีแต่ชื่อคอลัมน์ ต้องมีข้อมูลอย่างน้อย 1 แถว";
    return { rows: [], diagnostics: [source.at(["data"], message)] };
  } catch (error) {
    if (!(error instanceof ProbeviaError)) throw error;
    return {
      rows: [],
      diagnostics: error.diagnostics.map((problem) =>
        problem.file === undefined
          ? source.at(["data"], problem.message)
          : problem,
      ),
    };
  }
}

function prepareTest(
  loaded: LoadedTest,
  project: ProjectContext,
  library: FlowLibrary,
  pools: PoolLibrary,
  browsers: readonly Browser[],
  row?: DataRow,
): { tests: PreparedTest[]; diagnostics: Diagnostic[] } {
  const { file, source, test, body, hooks } = loaded;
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
  const mockvia = chooseMockvia(test, project);
  const problemWithStep = (step: Step) => {
    if (needsFullUrl && "goto" in step && !absoluteUrl.test(step.goto)) {
      return {
        path: ["goto"],
        message: "ไม่รู้ว่าเป็นเว็บไหน ใส่ target ใน test หรือใช้ URL เต็ม",
      };
    }
    const name = stepNameOf(step);
    if (mockvia || (name !== "mock" && name !== "expectMock")) return undefined;
    return {
      path: [name],
      message:
        test.mockvia === "off"
          ? `step ${name} ใช้ไม่ได้ เพราะ test นี้ตั้ง mockvia: off`
          : `step ${name} ใช้ไม่ได้ เพราะยังไม่ได้เปิดใช้ mockvia ใน probevia.config.yaml`,
    };
  };
  const cells = readRow(row, { ...config.variables, ...own.value }, project);
  const variables = { ...config.variables, ...own.value, ...cells.value };
  const runtimeNames = new Set<string>();
  const expand = (
    from: Source,
    steps: readonly Step[],
    how: Pick<ExpandOptions, "field" | "literal">,
  ) => {
    const expanded = expandSteps(from, steps, {
      library,
      pools,
      variables,
      env,
      secrets,
      runtimeNames,
      ...how,
      checkStep: problemWithStep,
    });
    const keptSession = findKeptSession(
      expanded.steps,
      library,
      config.settings.keepSession,
      baseUrl,
    );
    return { ...expanded, ...(keptSession ? { keptSession } : {}) };
  };
  const diagnostics: Diagnostic[] = [];
  const isOff = test.steps.length > 0 && !test.steps.some(isEnabled);
  if (!body && isOff) {
    diagnostics.push(source.at(["steps"], "ทุก step ใน test นี้ถูกปิดไว้"));
  }
  const partOf = (field: StepField): PreparedPart => {
    const expanded = expand(source, test[field] ?? [], { field });
    const { steps, keptSession } = expanded;
    diagnostics.push(...expanded.diagnostics);
    return {
      steps: steps.map(({ step }) => step),
      positions: steps.map(({ origin }) => origin),
      completions: new Map(
        steps.flatMap(({ complete, pools: used = [] }, index) =>
          complete ? [[index, { complete, pools: used }] as const] : [],
        ),
      ),
      ...(keptSession ? { keptSession } : {}),
      fileSteps: steps.map(({ fileStep = 0 }) => fileStep),
      fileStepCount: test[field]?.length ?? 0,
      revise: (step, fileStep) => {
        const place = source.positionOf([field, fileStep]);
        const from = new CallSource({ file, ...place });
        const revised = expand(from, [step], { field: "steps" });
        if (revised.diagnostics.length > 0) {
          throw new ProbeviaError(revised.diagnostics);
        }
        return revised.steps.map((item) => ({ ...item, fileStep }));
      },
    };
  };
  const scriptOf = (script: ProbeBody): PreparedPart => ({
    steps: [],
    positions: [],
    completions: new Map(),
    script: {
      body: script,
      variables,
      expand: (step, position) => {
        const from = new CallSource(position);
        const problems = checkStep(from, step, ["steps", 0]);
        if (problems.length > 0) throw new ProbeviaError(problems);
        const { diagnostics: found, ...call } = expand(from, [step], {
          literal: true,
        });
        if (found.length > 0) throw new ProbeviaError(found);
        return call;
      },
    },
  });
  const before = (hooks?.beforeEach ?? []).map(scriptOf);
  if (test.beforeEach) before.push(partOf("beforeEach"));
  const main = body ? scriptOf(body) : partOf("steps");
  const after = test.afterEach ? [partOf("afterEach")] : [];
  after.push(...(hooks?.afterEach ?? []).map(scriptOf));
  const known = new Set(pools.keys());
  const usedPools = [...before, main, ...after].flatMap(
    ({ completions, script }) => [
      ...[...completions.values()].flatMap((completion) => completion.pools),
      ...(script ? poolsInCode(String(script.body), library, known) : []),
    ],
  );
  const brokenPools = [...new Set(usedPools)].flatMap(
    (name) => pools.get(name)?.diagnostics ?? [],
  );
  return {
    tests: browsers.map((browser) => ({
      file,
      name: test.name,
      tags: test.tags ?? [],
      browser,
      ...(row ? { row: placeOf(row) } : {}),
      ...(baseUrl ? { baseUrl } : {}),
      ...(mockvia ? { mockvia } : {}),
      ...main,
      pools: [...new Set(usedPools)],
      beforeEach: before,
      afterEach: after,
    })),
    diagnostics: [
      ...own.diagnostics,
      ...cells.diagnostics,
      ...diagnostics,
      ...targetDiagnostics,
      ...brokenPools,
    ],
  };
}

async function loadAll(files: readonly string[]): Promise<LoadedTest[]> {
  const results = await Promise.allSettled(files.map(loadTests));
  const diagnostics: Diagnostic[] = [];
  const loaded: LoadedTest[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") {
      loaded.push(...result.value);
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

export interface PrepareStepsOptions {
  steps: readonly Step[];
  target?: string;
  variables?: TestFile["variables"];
}

export async function prepareSteps(
  project: ProjectContext,
  { steps, target, variables }: PrepareStepsOptions,
): Promise<PreparedTest> {
  const { root, settings } = project.config;
  const test: TestFile = {
    name: "-",
    steps: [...steps],
    ...(target === undefined ? {} : { target }),
    ...(variables === undefined ? {} : { variables }),
  };
  const source = new CallSource({ file: root, line: 1, column: 1 }, test);
  const library = await loadFlows(root);
  const { tests, diagnostics } = prepareTest(
    { file: root, source, test },
    project,
    library,
    loadPools(root, project.config.envName),
    [settings.browser],
  );
  if (diagnostics.length > 0) {
    throw new ProbeviaError(diagnostics.map(({ message }) => ({ message })));
  }
  return tests[0] as PreparedTest;
}

export async function prepareRun(
  options: PrepareOptions,
): Promise<PreparedRun> {
  const project = await loadProject(options);
  const { config } = project;
  const { paths = [options.path] } = options;
  const discovered = await Promise.all(
    paths.map((path) => discoverTests(options.cwd, config.root, path)),
  );
  const files = [...new Set(discovered.flat())];
  const everyFile = config.mockvia
    ? (await discoverTests(options.cwd, config.root, undefined)).length
    : files.length;
  const loaded = await loadAll(files);
  const selected = loaded.filter((test) => matches(test, options));
  const included = selected.filter(
    ({ test }) =>
      !test.env ||
      (config.envName !== undefined && test.env.includes(config.envName)),
  );
  const library = await loadFlows(config.root);
  const pools = loadPools(config.root, config.envName);
  checkKeepSession(project, library);
  const single = options.overrides?.browser;
  const forced = options.browsers ?? (single ? [single] : undefined);
  const readTable = tableReader(config.root);
  const prepared = await Promise.all(
    included.map(async (loadedTest) => {
      const { rows, diagnostics } = await rowsOf(loadedTest, readTable);
      const browsers = forced ??
        loadedTest.test.browsers ?? [config.settings.browser];
      const perRow = rows.map((row) =>
        prepareTest(loadedTest, project, library, pools, browsers, row),
      );
      return {
        tests: perRow.flatMap(({ tests }) => tests),
        diagnostics: [
          ...diagnostics,
          ...perRow.flatMap((result) => result.diagnostics),
        ],
      };
    }),
  );
  const diagnostics = mergeCallers(
    prepared.flatMap((result) => result.diagnostics),
  );
  if (diagnostics.length > 0) throw new ProbeviaError(diagnostics);
  return {
    project,
    tests: prepared.flatMap((result) => result.tests),
    pools,
    found: loaded.length,
    selected: included.length,
    excludedByEnvironment: selected.length - included.length,
    partial: included.length < loaded.length || files.length < everyFile,
  };
}
