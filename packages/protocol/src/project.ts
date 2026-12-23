import type { EngineMessage } from "@probevia/messages";
import type {
  Browser,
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
}

export interface SecretState {
  name: string;
  missingIn: string[];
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
  secrets: SecretState[];
}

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
      needsReview: boolean;
      variables: string[];
      steps: OpenedStep[];
    }
  | { written: "typescript"; file: string; source: string };

export interface FlowSummary {
  flow: string;
  name: string;
  params: Record<string, Scalar | null>;
  steps: Step[];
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
