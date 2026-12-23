import type { Step } from "@probevia/schema";
import type { ResolvedConfig } from "./config.js";

export interface SessionOptions {
  config: ResolvedConfig;
  baseUrl?: string;
}

export interface StepContext {
  signal: AbortSignal;
  timeoutMs: number;
}

export interface DriverSession {
  execute(step: Step, context: StepContext): Promise<void>;
  close(): Promise<void>;
}

export interface Driver {
  open(options: SessionOptions): Promise<DriverSession>;
}
