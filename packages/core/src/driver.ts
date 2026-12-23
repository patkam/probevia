import type { Browser, Step } from "@probevia/schema";
import type { ResolvedConfig } from "./config.js";

export type SessionState = unknown;

export interface SessionOptions {
  config: ResolvedConfig;
  testFile: string;
  browser: Browser;
  baseUrl?: string;
  headed?: boolean;
  state?: SessionState;
}

export interface StepContext {
  signal: AbortSignal;
  timeoutMs: number;
  usedFallback(locator: string): void;
  attachScreenshot(name: string, png: Uint8Array): Promise<void>;
  saveDownload(
    name: string,
    save: (file: string) => Promise<void>,
  ): Promise<void>;
}

export interface ScreenshotOptions {
  timeoutMs: number;
  settleMs: number;
}

export interface DriverSession {
  execute(step: Step, context: StepContext): Promise<void>;
  screenshot(options: ScreenshotOptions): Promise<Uint8Array>;
  saveState?(): Promise<SessionState>;
  close(): Promise<void>;
}

export interface Driver {
  open(options: SessionOptions): Promise<DriverSession>;
}
