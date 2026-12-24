import type { EngineMessage } from "@probevia/messages";
import type { Browser, Step } from "@probevia/schema";
import type { StepPhase } from "./project.js";

export type DebugStatus =
  "opening" | "running" | "paused" | "picking" | "done" | "closed";

export interface StepPlace {
  phase: StepPhase;
  index: number;
}

export interface NextStep extends StepPlace {
  step: Step;
  flows: string[];
  isFirst: boolean;
  error?: EngineMessage;
}

export interface Debugging {
  path: string;
  file: string;
  browser: Browser;
  row?: { number: number; label: string };
  status: DebugStatus;
  next?: NextStep;
  passed: readonly StepPlace[];
  error?: EngineMessage;
}
