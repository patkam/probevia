import type { EventEmitter } from "node:events";
import type {
  Browser,
  CommandOutput,
  GitState,
  MockUse,
  MockviaReport,
  NetworkReport,
  PoolUse,
  RunSource,
  SavedValue,
  SessionReport,
  Step,
  StepProblem,
  StepStorage,
} from "@probevia/schema";
import type { RowPlace } from "./data-table.js";
import type { HookName } from "./define-test.js";
import type { FilePosition } from "./diagnostics.js";
import type { RefuseNavigation } from "./driver.js";
import type { StepOrigin } from "./expand.js";
import type { PreparedTest } from "./prepare.js";
import type { RunFolder } from "./run-folder.js";
import type { StepDebugger } from "./step-debugger.js";

export type StepStatus = "passed" | "failed" | "skipped";

export interface Screenshot {
  name: string;
  path: string;
  automatic: boolean;
}

export interface SavedDownload {
  name: string;
  path: string;
  size: number;
}

export interface StepResult {
  step: Step;
  phase?: HookName;
  position: StepOrigin;
  status: StepStatus;
  durationMs: number;
  startedAt?: number;
  videoTimeMs?: number;
  storage?: StepStorage;
  reusedSession?: true;
  error?: string;
  problem?: StepProblem;
  usedFallback?: string;
  screenshots: Screenshot[];
  screenshotError?: string;
  downloads?: SavedDownload[];
  saved?: SavedValue;
  output?: CommandOutput;
}

export interface AttemptResult {
  status: "passed" | "failed";
  startedAt: Date;
  durationMs: number;
  error?: string;
  errorAt?: FilePosition;
}

export interface TestRecording {
  video?: string;
  videoError?: string;
  network?: NetworkReport;
  networkError?: string;
}

export interface TestResult extends TestRecording {
  file: string;
  name: string;
  tags: string[];
  browser: Browser;
  browserVersion?: string;
  row?: RowPlace;
  status: "passed" | "failed";
  startedAt: Date;
  durationMs: number;
  steps: StepResult[];
  session?: SessionReport;
  pools?: PoolUse[];
  mockvia?: MockUse;
  error?: string;
  errorAt?: FilePosition;
  flaky?: true;
  stopped?: true;
  attempts?: AttemptResult[];
}

export interface RunResult {
  id: string;
  source?: RunSource;
  git?: GitState;
  dir: string;
  startedAt: Date;
  durationMs: number;
  status: "passed" | "failed";
  stopped?: true;
  mockvia?: MockviaReport;
  tests: TestResult[];
}

export type RunEvents = EventEmitter<{
  runStart: [folder: RunFolder];
  testStart: [test: PreparedTest];
  stepEnd: [step: StepResult, test: PreparedTest];
  sessionExpired: [flow: string, test: PreparedTest];
  testRetry: [failed: AttemptResult, attempt: number, attempts: number];
  testEnd: [result: TestResult];
  preview: [png: Uint8Array, test: PreparedTest];
  warning: [message: string];
  runEnd: [result: RunResult];
}>;

export interface RunOptions {
  source?: RunSource;
  refuseNavigation?: RefuseNavigation;
  refuseStep?(step: Step): string | undefined;
  headed?: boolean;
  events?: RunEvents;
  signal?: AbortSignal;
  debug?: StepDebugger;
}
