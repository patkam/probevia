import type { Browser, Step } from "@probevia/schema";
import type { ResolvedConfig } from "./config.js";

export type SessionState = unknown;

export interface RecordingOptions {
  dir: string;
  video: boolean;
  network: boolean;
}

export interface SessionRecording {
  video?: { file: string; startedAt: number };
  videoError?: string;
  har?: string;
  networkError?: string;
}

export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  httpOnly: boolean;
}

export interface StorageSnapshot {
  origin: string;
  localStorage?: Record<string, string>;
  sessionStorage?: Record<string, string>;
  cookies: StoredCookie[];
}

export interface SessionOptions {
  config: ResolvedConfig;
  testFile: string;
  browser: Browser;
  baseUrl?: string;
  headed?: boolean;
  state?: SessionState;
  recording?: RecordingOptions;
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
  readStorage?(): Promise<StorageSnapshot | undefined>;
  stopRecording?(): Promise<SessionRecording>;
  close(): Promise<void>;
}

export interface Driver {
  open(options: SessionOptions): Promise<DriverSession>;
}
