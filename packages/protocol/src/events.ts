import type { EngineMessage } from "@probevia/messages";
import type { Browser, DownloadableBrowser, Step } from "@probevia/schema";
import type { Debugging } from "./debugging.js";
import type {
  BrowserDownload,
  PlannedStep,
  RunStatus,
  StepPhase,
} from "./project.js";
import type { PickedElement, PointedElement, Recording } from "./recording.js";

export interface RunningTest {
  file: string;
  name: string;
  browser: Browser;
  row?: { number: number; label: string };
  steps: PlannedStep[];
}

export interface FinishedStep {
  phase: StepPhase;
  step: Step;
  status: "passed" | "failed" | "skipped";
  durationMs: number;
  reusedSession: boolean;
  error?: EngineMessage;
}

export type EngineEvent =
  | { type: "projectChanged"; path: string }
  | {
      type: "runStarted";
      runId: string;
      path: string;
      environment?: string;
      tests: RunningTest[];
    }
  | { type: "testStarted"; runId: string; test: number }
  | { type: "testRestarted"; runId: string; test: number; attempt: number }
  | { type: "stepFinished"; runId: string; test: number; result: FinishedStep }
  | { type: "runPreview"; runId: string; test: number; png: string }
  | {
      type: "testFinished";
      runId: string;
      test: number;
      status: RunStatus;
      durationMs: number;
      flaky: boolean;
      stopped: boolean;
      error?: EngineMessage;
    }
  | { type: "runWarning"; runId: string; message: EngineMessage }
  | {
      type: "runFinished";
      runId: string;
      status: RunStatus;
      stopped: boolean;
      durationMs: number;
      reportFile: string;
    }
  | { type: "runBroken"; runId: string; message: EngineMessage }
  | { type: "exportProgress"; to: string; done: number; total: number }
  | { type: "recordingChanged"; recording: Recording }
  | { type: "elementPointed"; element: PointedElement | null }
  | { type: "elementPicked"; element: PickedElement | null }
  | { type: "debugChanged"; debug: Debugging }
  | { type: "debugPointed"; element: PointedElement | null }
  | { type: "debugPicked"; element: PickedElement | null }
  | {
      type: "browserProgress";
      browser: DownloadableBrowser;
      progress: BrowserDownload;
    }
  | {
      type: "browserInstalled";
      browser: DownloadableBrowser;
      ok: boolean;
      cancelled: boolean;
    };

export type EventOf<Type extends EngineEvent["type"]> = Extract<
  EngineEvent,
  { type: Type }
>;
