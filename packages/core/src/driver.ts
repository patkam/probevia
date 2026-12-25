import type {
  Browser,
  ElementKind,
  Locator,
  SimpleLocator,
  Step,
} from "@probevia/schema";
import type { ResolvedConfig } from "./config.js";

export type SessionState = unknown;

export type RefuseNavigation = (url: string) => string | undefined;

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

export interface InterceptedRequest {
  method: string;
  url: string;
  headers: Readonly<Record<string, string>>;
  body?: Uint8Array;
}

export type InterceptedReply =
  | { action: "continue" }
  | { action: "abort" }
  | {
      action: "reply";
      status: number;
      headers: [string, string][];
      body: Uint8Array;
    };

export interface RequestInterceptor {
  matches(url: string): boolean;
  handle(request: InterceptedRequest): Promise<InterceptedReply>;
}

export interface SessionOptions {
  config: ResolvedConfig;
  testFile: string;
  browser: Browser;
  baseUrl?: string;
  headed?: boolean;
  state?: SessionState;
  refuseNavigation?: RefuseNavigation;
  intercept?: RequestInterceptor;
  recording?: RecordingOptions;
}

export interface StepContext {
  signal: AbortSignal;
  timeoutMs: number;
  usedFallback(locator: string): void;
  typedPassword?(text: string): void;
  saveValue(name: string, value: string): void;
  attachScreenshot(name: string, png: Uint8Array): Promise<void>;
  saveDownload(
    name: string,
    save: (file: string) => Promise<void>,
  ): Promise<void>;
}

export interface ScreenshotOptions {
  timeoutMs: number;
  settleMs: number;
  fullPage?: boolean;
}

export interface SnapshotOptions {
  maxTokens: number;
  from: number;
}

export interface PageSnapshot {
  url: string;
  title: string;
  lines: string[];
  next?: number;
}

export interface DriverSession {
  readonly browserVersion?: string;
  execute(step: Step, context: StepContext): Promise<void>;
  screenshot(options: ScreenshotOptions): Promise<Uint8Array>;
  saveState?(): Promise<SessionState>;
  snapshot?(options: SnapshotOptions): Promise<PageSnapshot>;
  suggestLocators?(
    locator: SimpleLocator,
    timeoutMs: number,
  ): Promise<SimpleLocator[]>;
  readStorage?(): Promise<StorageSnapshot | undefined>;
  stopRecording?(): Promise<SessionRecording>;
  close(): Promise<void>;
}

export type WatchMode = "off" | "record" | "pick";

export interface NamedElement {
  kind: ElementKind;
  name: string;
}

export interface FoundElement extends NamedElement {
  locators: SimpleLocator[];
  picture?: Uint8Array;
}

export interface PickedElement extends FoundElement {
  text: string;
  value?: string;
  visible: boolean;
  enabled: boolean;
}

export type UserAction =
  | { type: "goto"; url: string }
  | { type: "click"; element: FoundElement }
  | {
      type: "type";
      element: FoundElement;
      field: string;
      text: string;
      password: boolean;
    }
  | { type: "select"; element: FoundElement; options: string[] }
  | { type: "press"; key: string; element?: FoundElement }
  | { type: "tab"; number: number }
  | { type: "dialog"; accepted: boolean; text?: string };

export type WatchProblem =
  "newTab" | "dialog" | "file" | "lostElement" | "weakLocator" | "blockedClick";

export interface WatchEvents {
  action(action: UserAction): void;
  pointed(element: NamedElement | undefined): void;
  picked(element: PickedElement | undefined): void;
  problem(problem: WatchProblem): void;
  closed(): void;
}

export interface WatchOptions extends SessionOptions {
  labels: Readonly<Record<ElementKind, string>>;
  events: WatchEvents;
}

export interface LocatorTrial {
  count: number;
  better: SimpleLocator[];
}

export interface WatchedSession extends DriverSession {
  setMode(mode: WatchMode): Promise<void>;
  tryLocator(locator: Locator): Promise<LocatorTrial>;
}

export interface Driver {
  defaultBrowser?(): Browser;
  open(options: SessionOptions): Promise<DriverSession>;
  watch?(options: WatchOptions): Promise<WatchedSession>;
}
