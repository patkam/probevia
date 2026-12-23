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
  attachScreenshot(name: string, png: Uint8Array): Promise<void>;
}

export interface ScreenshotOptions {
  timeoutMs: number;
  settleMs: number;
}

export interface DriverSession {
  execute(step: Step, context: StepContext): Promise<void>;
  screenshot(options: ScreenshotOptions): Promise<Uint8Array>;
  close(): Promise<void>;
}

export interface Driver {
  open(options: SessionOptions): Promise<DriverSession>;
}
