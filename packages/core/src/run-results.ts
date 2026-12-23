import type { EventEmitter } from "node:events";
import type {
  Browser,
  CommandOutput,
  SessionReport,
  Step,
} from "@probevia/schema";
import type { HookName } from "./define-test.js";
import type { FilePosition } from "./diagnostics.js";
import type { StepOrigin } from "./expand.js";
import type { PreparedTest } from "./prepare.js";
import type { RunFolder } from "./run-folder.js";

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
  reusedSession?: true;
  error?: string;
  usedFallback?: string;
  screenshots: Screenshot[];
  screenshotError?: string;
  downloads?: SavedDownload[];
  output?: CommandOutput;
}

export interface AttemptResult {
  status: "passed" | "failed";
  startedAt: Date;
  durationMs: number;
  error?: string;
  errorAt?: FilePosition;
}

export interface TestResult {
  file: string;
  name: string;
  tags: string[];
  browser: Browser;
  status: "passed" | "failed";
  startedAt: Date;
  durationMs: number;
  steps: StepResult[];
  session?: SessionReport;
  error?: string;
  errorAt?: FilePosition;
  flaky?: true;
  attempts?: AttemptResult[];
}

export interface RunResult {
  id: string;
  dir: string;
  startedAt: Date;
  durationMs: number;
  status: "passed" | "failed";
  tests: TestResult[];
}

export type RunEvents = EventEmitter<{
  runStart: [folder: RunFolder];
  testStart: [test: PreparedTest];
  stepEnd: [step: StepResult, test: PreparedTest];
  sessionExpired: [flow: string, test: PreparedTest];
  testRetry: [failed: AttemptResult, attempt: number, attempts: number];
  testEnd: [result: TestResult];
  runEnd: [result: RunResult];
}>;

export interface RunOptions {
  headed?: boolean;
  events?: RunEvents;
}
