import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ElementKind, Locator, Step } from "@probevia/schema";
import type { ProjectContext } from "./config.js";
import type {
  Driver,
  FoundElement,
  LocatorTrial,
  NamedElement,
  PickedElement,
  UserAction,
  WatchedSession,
  WatchMode,
  WatchProblem,
} from "./driver.js";
import {
  passwordVariable,
  withFallback,
  writeLocators,
  writeText,
} from "./literal-text.js";
import {
  type PreparedTest,
  type PrepareStepsOptions,
  prepareSteps,
} from "./prepare.js";
import { timeoutFor } from "./test-attempt.js";
import { withinTime } from "./within-time.js";

export const thumbnailsFolder = ".probevia/thumbs";

const mostFallbacks = 3;

export type RecordingStatus =
  "opening" | "recording" | "paused" | "picking" | "closed";

export type RecordingProblem = WatchProblem | "password";

export interface ReplayStop {
  step: Step;
  message?: string;
}

export interface RecordingState {
  status: RecordingStatus;
  steps: readonly Step[];
  recordedMs: number;
  problems: readonly RecordingProblem[];
  replayStopped?: ReplayStop;
}

export interface PickedForStep extends NamedElement {
  locator: Locator;
  text: string;
  value?: string;
  visible: boolean;
  enabled: boolean;
  thumbnail?: string;
}

export interface RecordingEvents {
  changed(state: RecordingState): void;
  pointed(element: NamedElement | undefined): void;
  picked(element: PickedForStep | undefined): void;
}

export interface RecordingSessionOptions
  extends Omit<PrepareStepsOptions, "steps"> {
  project: ProjectContext;
  driver: Driver;
  url?: string;
  replay?: readonly Step[];
  record: boolean;
  headed?: boolean;
  labels: Readonly<Record<ElementKind, string>>;
  events: RecordingEvents;
}

export class RecordingSession {
  readonly #options: RecordingSessionOptions;
  readonly #steps: Step[] = [];
  readonly #problems = new Set<RecordingProblem>();
  #session: WatchedSession | undefined;
  #baseUrl: string | undefined;
  #status: RecordingStatus = "opening";
  #resting: "recording" | "paused" = "paused";
  #replayStopped: ReplayStop | undefined;
  #recordedMs = 0;
  #recordingSince: number | undefined;
  #typing: string | undefined;
  #work: Promise<unknown> = Promise.resolve();

  private constructor(options: RecordingSessionOptions) {
    this.#options = options;
  }

  static async open(
    options: RecordingSessionOptions,
  ): Promise<RecordingSession> {
    const session = new RecordingSession(options);
    await session.#open();
    return session;
  }

  get state(): RecordingState {
    const running =
      this.#recordingSince === undefined
        ? 0
        : Date.now() - this.#recordingSince;
    return {
      status: this.#status,
      steps: [...this.#steps],
      recordedMs: this.#recordedMs + running,
      problems: [...this.#problems],
      ...(this.#replayStopped ? { replayStopped: this.#replayStopped } : {}),
    };
  }

  async setStatus(
    status: Extract<RecordingStatus, "recording" | "paused" | "picking">,
  ): Promise<void> {
    if (this.#status === "closed" || !this.#session) return;
    if (status !== "picking") this.#resting = status;
    const mode: WatchMode = (
      { recording: "record", paused: "off", picking: "pick" } as const
    )[status];
    await this.#session.setMode(mode);
    await this.#work;
    this.#become(status);
  }

  add(step: Step): void {
    this.#push(step);
  }

  remove(index: number): void {
    this.#steps.splice(index, 1);
    this.#typing = undefined;
    this.#changed();
  }

  async tryLocator(locator: Locator): Promise<LocatorTrial> {
    if (!this.#session || this.#status === "closed") {
      throw new Error("browser ที่ใช้ลองปิดไปแล้ว");
    }
    const { project, target, variables } = this.#options;
    const { steps } = await prepareSteps(project, {
      steps: [{ hover: locator }],
      ...(target === undefined ? {} : { target }),
      ...(variables === undefined ? {} : { variables }),
    });
    const [step] = steps;
    const resolved = step && "hover" in step ? step.hover : locator;
    const { count, better } = await this.#session.tryLocator(resolved);
    return { count, better: writeLocators(better, project) };
  }

  async close(): Promise<void> {
    if (this.#status !== "closed") await this.#session?.setMode("off");
    await this.#work;
    this.#become("closed");
    await this.#session?.close();
  }

  async #open(): Promise<void> {
    const { project, driver, target, variables, events, record } =
      this.#options;
    const { config, secrets } = project;
    if (!driver.watch) throw new Error("browser นี้อัดการใช้งานไม่ได้");
    const prepared = await prepareSteps(project, {
      steps: this.#options.replay ?? [],
      ...(target === undefined ? {} : { target }),
      ...(variables === undefined ? {} : { variables }),
    });
    this.#baseUrl = prepared.baseUrl;
    this.#changed();
    this.#session = await driver.watch({
      config,
      testFile: config.root,
      browser: config.settings.browser,
      headed: this.#options.headed ?? true,
      ...(this.#baseUrl === undefined ? {} : { baseUrl: this.#baseUrl }),
      labels: this.#options.labels,
      events: {
        action: (action) => this.#inTurn(() => this.#record(action)),
        pointed: (element) =>
          events.pointed(
            element && { ...element, name: secrets.mask(element.name) },
          ),
        picked: (element) => this.#inTurn(() => this.#picked(element)),
        problem: (problem) => this.#report(problem),
        closed: () => {
          this.#become("closed");
          void this.#session?.close().catch(() => {});
        },
      },
    });
    try {
      await this.#openFirstPage(prepared);
    } catch (error) {
      await this.#session.close();
      this.#become("closed");
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(secrets.mask(message));
    }
    await this.setStatus(record ? "recording" : "paused");
  }

  async #openFirstPage(prepared: PreparedTest): Promise<void> {
    if (prepared.steps.length > 0) {
      await this.#replay(prepared);
      return;
    }
    const start = this.#options.url ?? this.#baseUrl;
    if (start === undefined || !URL.canParse(start, this.#baseUrl)) {
      throw new Error("ใส่ URL ที่จะเริ่มแบบเต็ม เช่น https://shop.example.com");
    }
    const url = new URL(start, this.#baseUrl).href;
    await this.#execute({ goto: url });
    if (this.#options.record) this.#push({ goto: this.#writeUrl(url) });
  }

  async #replay({ steps, completions }: PreparedTest): Promise<void> {
    const { secrets } = this.#options.project;
    for (const [index, step] of steps.entries()) {
      const needsRun =
        "shell" in step ||
        "file" in step ||
        "download" in step ||
        completions.has(index);
      if (needsRun) {
        this.#replayStopped = { step };
        return;
      }
      try {
        await this.#execute(step);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.#replayStopped = { step, message: secrets.mask(message) };
        return;
      }
    }
  }

  #execute(step: Step): Promise<void> {
    const { config } = this.#options.project;
    const timeoutMs = timeoutFor(step, config.settings.timeout);
    return withinTime(timeoutMs, async (signal) =>
      this.#session?.execute(step, {
        signal,
        timeoutMs,
        usedFallback: () => {},
        attachScreenshot: async () => {},
        saveDownload: async () => {},
      }),
    );
  }

  #inTurn(work: () => Promise<void>): void {
    this.#work = this.#work.then(work).catch(() => this.#report("lostElement"));
  }

  async #record(action: UserAction): Promise<void> {
    const step = await this.#toStep(action);
    if (action.type === "type" && action.password) this.#report("password");
    const continues =
      action.type === "type" &&
      this.#typing === action.field &&
      this.#steps.length > 0;
    if (continues) this.#steps.pop();
    this.#push(step);
    this.#typing = action.type === "type" ? action.field : undefined;
  }

  async #toStep(action: UserAction): Promise<Step> {
    const { project } = this.#options;
    if (action.type === "goto") return { goto: this.#writeUrl(action.url) };
    if (action.type === "press" && !action.element) {
      return { press: action.key };
    }
    const found = action.element as FoundElement;
    const locator = this.#locatorOf(found);
    const thumbnail = await this.#saveThumbnail(found.picture);
    const options = thumbnail === undefined ? {} : { thumbnail };
    switch (action.type) {
      case "click":
        return { click: locator, ...options };
      case "press":
        return { press: { key: action.key, into: locator }, ...options };
      case "type": {
        const text = action.password
          ? passwordVariable
          : writeText(action.text, project);
        return { type: { into: locator, text }, ...options };
      }
      case "select": {
        const chosen = action.options.map((option) =>
          writeText(option, project),
        );
        const option = chosen.length === 1 ? (chosen[0] as string) : chosen;
        return { select: { from: locator, option }, ...options };
      }
    }
  }

  #locatorOf({ locators }: FoundElement): Locator {
    const [primary, ...others] = writeLocators(locators, this.#options.project);
    if (!primary) throw new Error("no locator");
    return withFallback([primary, ...others], mostFallbacks) as Locator;
  }

  async #saveThumbnail(
    picture: Uint8Array | undefined,
  ): Promise<string | undefined> {
    if (!picture) return undefined;
    const { root } = this.#options.project.config;
    const hash = createHash("sha256").update(picture).digest("hex");
    const path = `${thumbnailsFolder}/${hash.slice(0, 16)}.png`;
    await mkdir(join(root, thumbnailsFolder), { recursive: true });
    await writeFile(join(root, path), picture);
    return path;
  }

  async #picked(element: PickedElement | undefined): Promise<void> {
    const { project, events } = this.#options;
    try {
      if (!element) return events.picked(undefined);
      const { kind, name, text, value, visible, enabled, picture } = element;
      const thumbnail = await this.#saveThumbnail(picture);
      events.picked({
        kind,
        name: project.secrets.mask(name),
        locator: this.#locatorOf(element),
        text: writeText(text, project),
        ...(value === undefined ? {} : { value: writeText(value, project) }),
        visible,
        enabled,
        ...(thumbnail === undefined ? {} : { thumbnail }),
      });
    } finally {
      await this.#session?.setMode(
        this.#resting === "recording" ? "record" : "off",
      );
      this.#become(this.#resting);
    }
  }

  #writeUrl(url: string): string {
    const { project } = this.#options;
    const parsed = new URL(url);
    const base = this.#baseUrl && new URL(this.#baseUrl);
    const isOwn = base && base.origin === parsed.origin;
    const { pathname, search, hash } = parsed;
    const readable = decodeUrl(
      isOwn ? `${pathname}${search}${hash}` : url,
      url,
    );
    return writeText(readable, project);
  }

  #push(step: Step): void {
    this.#steps.push(step);
    this.#typing = undefined;
    this.#changed();
  }

  #report(problem: RecordingProblem): void {
    if (this.#problems.has(problem)) return;
    this.#problems.add(problem);
    this.#changed();
  }

  #become(status: RecordingStatus): void {
    if (this.#status === "closed" || this.#status === status) return;
    if (this.#recordingSince !== undefined) {
      this.#recordedMs += Date.now() - this.#recordingSince;
      this.#recordingSince = undefined;
    }
    if (status === "recording") this.#recordingSince = Date.now();
    this.#status = status;
    this.#changed();
  }

  #changed(): void {
    this.#options.events.changed(this.state);
  }
}

function decodeUrl(shown: string, url: string): string {
  try {
    const decoded = decodeURI(shown);
    return new URL(decoded, url).href === url ? decoded : shown;
  } catch {
    return shown;
  }
}

export function targetFor(
  url: string,
  targets: ProjectContext["config"]["targets"],
): string | undefined {
  const { origin } = new URL(url);
  return Object.keys(targets).find((name) => {
    const { baseUrl = "" } = targets[name] ?? {};
    return URL.canParse(baseUrl) && new URL(baseUrl).origin === origin;
  });
}
