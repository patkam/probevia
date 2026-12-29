import type { EngineMessage } from "@probevia/messages";
import type {
  Browser,
  DataSource,
  MockviaSettings,
  Results,
  RunSource,
  Scalar,
  Settings,
  Step,
} from "@probevia/schema";

export interface Problem {
  message: EngineMessage;
  file?: string;
  line?: number;
  column?: number;
}

export type RunStatus = "passed" | "failed";

export interface RunSummary {
  id: string;
  startedAt: string;
  durationMs: number;
  status: RunStatus;
  stopped: boolean;
  environment?: string;
  browsers: Browser[];
  source?: RunSource;
  passed: number;
  failed: number;
  tests: string[];
  reportFile: string;
}

export interface RunPage {
  runs: RunSummary[];
  total: number;
  environments: string[];
}

export interface AttentionTest {
  file: string;
  name: string;
}

export interface FailingTest extends AttentionTest {
  runId: string;
  browser: Browser;
  row?: number;
  step?: number;
  error?: EngineMessage;
}

export interface FlakyTest extends AttentionTest {
  runs: number;
  failures: number;
}

export interface ProjectOverview {
  written: number;
  passed: number;
  failed: number;
  averageMs?: number;
  averageTestMs?: number;
  days: { day: string; passed: number; failed: number }[];
  failing: FailingTest[];
  flaky: FlakyTest[];
  neverRun: AttentionTest[];
}

export type ProjectState = "ready" | "missing" | "noConfig" | "invalid";

export interface ProjectSummary {
  path: string;
  state: ProjectState;
  problems: Problem[];
  name?: string;
  browser?: Browser;
  usesDefaultBrowser?: boolean;
  url?: string;
  environments: string[];
  defaultEnvironment?: string;
  testCount: number;
  lastRun?: RunSummary;
}

export interface EnvironmentSettings {
  name: string;
  targets: Record<string, string>;
  variables: Record<string, Scalar>;
  mockvia: MockviaSettings;
}

export interface SecretState {
  name: string;
  usedIn: string[];
  ownIn: string[];
  missingIn: string[];
  isOnComputer: boolean;
}

export type CaptureSettings = Required<NonNullable<Settings["capture"]>>;

export interface ProjectSettings {
  name: string;
  targets: { name: string; baseUrl: string }[];
  environments: EnvironmentSettings[];
  defaultEnvironment?: string;
  browser?: Browser;
  defaultBrowser: Browser;
  timeout: string;
  retries: number;
  capture: CaptureSettings;
  network: boolean;
  resultsDir: string;
  mcp: McpSettings;
  mockvia: MockviaSettings;
  secrets: SecretState[];
}

export interface McpSettings {
  enabled: boolean;
  allowlist: string[];
  setupText: string;
}

export interface MockSummary {
  id: string;
  method: string;
  url: string;
  responses: { id: string; status?: number }[];
  matchers: { id: string; response?: string }[];
  defaultResponse?: string;
}

export type MockviaStatus =
  | { state: "off" }
  | { state: "unreachable"; url: string; problem: EngineMessage }
  | {
      state: "ready";
      url: string;
      project: string;
      mocks: MockSummary[];
      presets: string[];
      patterns: string[];
    };

export interface BrowserDownload {
  file: number;
  percent: number;
  megabytes: number;
}

export interface BrowserState {
  browser: Browser;
  installed: boolean;
  downloading?: BrowserDownload;
}

export interface RunResults {
  results: Results;
  folder: string;
  files: string;
  reportFile: string;
}

export interface TestRun {
  runId: string;
  startedAt: string;
  status: RunStatus;
  stopped: boolean;
}

export interface PoolSummary {
  name: string;
  file: string;
  columns: { name: string; secret: boolean }[];
  available: number;
  reserved: number;
  used: number;
  warnAt: number;
  problems: Problem[];
}

export interface PoolRow {
  key: string;
  number: number;
  values: Record<string, string | null>;
  status: "available" | "reserved" | "used";
  runId?: string;
  testFile?: string;
  testName?: string;
  updatedAt: string;
}

export interface PoolImport {
  file: string;
  added: number;
  repeated: number;
}

export type StepPhase = "beforeEach" | "steps" | "afterEach";

export interface PlannedStep {
  phase: StepPhase;
  step: Step;
}

export interface OpenedStep extends PlannedStep {
  line: number;
}

export type OpenedTest =
  | {
      written: "yaml";
      file: string;
      name: string;
      version: string;
      text: string;
      needsReview: boolean;
      variables: string[];
      data?: DataSource;
      steps: OpenedStep[];
    }
  | { written: "typescript"; file: string; source: string };

export interface TestData extends DataSource {
  version: string;
  sheets: string[];
  columns: { name: string; isSecret: boolean }[];
  rows: {
    number: number;
    line: number;
    values: Readonly<Record<string, string>>;
  }[];
  readOnly: "formulas" | false;
  growable: boolean;
}

export interface SavedSteps {
  version: string;
  text: string;
}

export type FlowParams = Record<string, Scalar | null>;

export interface OpenedFlow extends SavedSteps {
  file: string;
  name: string;
  params: FlowParams;
  steps: OpenedStep[];
}

export interface FlowSummary {
  flow: string;
  file: string;
  name: string;
  readable: boolean;
  params: FlowParams;
  keepSession: boolean;
  steps: Step[];
  tests: string[];
  callers: string[];
}

export interface TestSummary {
  file: string;
  suite: string;
  name: string;
  tags: string[];
  browsers: Browser[];
  written: "yaml" | "typescript";
  steps?: PlannedStep[];
  needsReview: boolean;
  runsCommands: boolean;
  lastResult?: { status: RunStatus; startedAt: string };
}

export interface TestList {
  tests: TestSummary[];
  problems: Problem[];
}

export type PackedKind = "test" | "flow" | "data" | "file" | "picture";

export interface PackageNeeds {
  environments: string[];
  targets: string[];
  variables: string[];
  secrets: string[];
  pools: string[];
}

export interface TestExport {
  name: string;
  files: { path: string; kind: PackedKind }[];
  missing: string[];
  needs: PackageNeeds;
  secrets: { file: string; name: string }[];
}

export interface ImportItem {
  path: string;
  kind: PackedKind;
  state: "new" | "same" | "taken";
  name?: string;
  takenBy?: string;
  commands: string[];
}

export interface TestImport {
  version: string;
  items: ImportItem[];
  problems: Problem[];
  missing: string[];
  ignored: string[];
  needs: PackageNeeds;
}
