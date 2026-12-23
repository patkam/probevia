import type { Browser, Step } from "@probevia/schema";
import type { ResolvedConfig } from "./config.js";

export interface SessionOptions {
  config: ResolvedConfig;
  testFile: string;
  browser: Browser;
  baseUrl?: string;
  headed?: boolean;
}

export interface StepContext {
  signal: AbortSignal;
  timeoutMs: number;
  usedFallback(locator: string): void;
}

export interface DriverSession {
  execute(step: Step, context: StepContext): Promise<void>;
  close(): Promise<void>;
}

export interface Driver {
  open(options: SessionOptions): Promise<DriverSession>;
}
