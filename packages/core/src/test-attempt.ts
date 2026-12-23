import type { Step } from "@probevia/schema";
import type { ProjectContext } from "./config.js";
import type { Driver, DriverSession, SessionState } from "./driver.js";
import { parseDuration } from "./duration.js";
import type { StepOrigin } from "./expand.js";
import type { PreparedTest } from "./prepare.js";
import type { RunOptions, StepResult } from "./run-results.js";
import type { ScreenshotFolder } from "./screenshot-folder.js";
import { type FinishedStep, StepRecorder } from "./step-recorder.js";
import { withinTime } from "./within-time.js";

const screenshotTimeoutMs = 5000;
const settleMs = 500;
const saveStateTimeoutMs = 5000;

export interface AttemptOptions {
  test: PreparedTest;
  project: ProjectContext;
  driver: Driver;
  images: ScreenshotFolder;
  options: RunOptions;
  state: SessionState | undefined;
}

export interface AttemptOutcome {
  steps: StepResult[];
  failure?: string;
  savedState?: SessionState;
  sessionExpired: boolean;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function timeoutFor(step: Step, defaultTimeout: string): number {
  if (step.timeout) return parseDuration(step.timeout);
  const base = parseDuration(defaultTimeout);
  return "wait" in step && typeof step.wait === "string"
    ? base + parseDuration(step.wait)
    : base;
}

function leavesPageAlone(step: Step): boolean {
  return (
    "expect" in step ||
    "wait" in step ||
    ("storage" in step && "expect" in step.storage)
  );
}

export class TestAttempt {
  readonly #options: AttemptOptions;
  readonly #steps: StepResult[] = [];
  readonly #recorder: StepRecorder;
  #resumed: StepResult[] | undefined;
  #session: DriverSession | undefined;
  #failure: string | undefined;
  #savedState: SessionState | undefined;

  constructor(options: AttemptOptions) {
    this.#options = options;
    this.#recorder = new StepRecorder({
      photograph: (settle) => this.#photograph(settle),
      attach: ({ number, result, photoName = "" }, png) =>
        this.#attach(number, result, photoName, png, true),
      record: (result) => {
        if (this.#resumed) this.#resumed.push(result);
        else this.#record(result);
      },
      explain: (error) => this.#mask(error),
    });
  }

  async execute(): Promise<AttemptOutcome> {
    const { test, state } = this.#options;
    let reused = 0;
    if (test.keptSession && state !== undefined) {
      const resumed = await this.#resume(state);
      if (!resumed) {
        await this.#close();
        return { steps: [], sessionExpired: true };
      }
      reused = resumed.length;
      for (const step of resumed) this.#record(step);
    }
    try {
      this.#session ??= await this.#open();
      for (const index of test.steps.keys()) {
        if (index >= reused) await this.#runStep(index);
      }
      await this.#recorder.flush();
    } catch (error) {
      this.#failure = this.#mask(error);
    }
    const closeFailure = await this.#close();
    this.#failure ??= closeFailure;
    const unchecked =
      test.keptSession?.checksFrom === test.keptSession?.stepCount;
    return {
      steps: this.#steps,
      sessionExpired: reused > 0 && unchecked && this.#failure !== undefined,
      ...(this.#failure === undefined ? {} : { failure: this.#failure }),
      ...(this.#savedState === undefined
        ? {}
        : { savedState: this.#savedState }),
    };
  }

  async #resume(state: SessionState): Promise<StepResult[] | undefined> {
    const { stepCount = 0, checksFrom = 0 } =
      this.#options.test.keptSession ?? {};
    try {
      this.#session = await this.#open(state);
    } catch {
      return undefined;
    }
    const results: StepResult[] = [];
    this.#resumed = results;
    for (let index = 0; index < stepCount; index += 1) {
      if (index < checksFrom) {
        results.push({ ...this.#skipped(index), reusedSession: true });
        continue;
      }
      const result = await this.#perform(index);
      if (result.status === "failed") return undefined;
    }
    await this.#recorder.flush();
    this.#resumed = undefined;
    return results;
  }

  async #runStep(index: number): Promise<void> {
    if (this.#failure !== undefined) {
      this.#record(this.#skipped(index));
      return;
    }
    const result = await this.#perform(index);
    this.#failure = result.error;
    const { keptSession } = this.#options.test;
    if (result.status === "passed" && index + 1 === keptSession?.stepCount) {
      await this.#saveState();
    }
  }

  async #saveState(): Promise<void> {
    try {
      this.#savedState = await withinTime(saveStateTimeoutMs, async () =>
        this.#session?.saveState?.(),
      );
    } catch {
      this.#savedState = undefined;
    }
  }

  async #perform(index: number): Promise<StepResult> {
    const { step } = this.#stepAt(index);
    if (!leavesPageAlone(step)) await this.#recorder.flush();
    const { config } = this.#options.project;
    const session = this.#session as DriverSession;
    const result = this.#skipped(index);
    const started = performance.now();
    try {
      const timeoutMs = timeoutFor(step, config.settings.timeout);
      await withinTime(timeoutMs, (signal) =>
        session.execute(step, {
          signal,
          timeoutMs,
          usedFallback: (locator) => {
            result.usedFallback = locator;
          },
          attachScreenshot: (name, png) =>
            this.#attach(index + 1, result, name, png, false),
        }),
      );
      result.status = "passed";
    } catch (error) {
      result.status = "failed";
      result.error = this.#mask(error);
    }
    result.durationMs = performance.now() - started;
    const photoName = this.#photoNameFor(result);
    const finished: FinishedStep = { number: index + 1, result };
    this.#recorder.add(photoName ? { ...finished, photoName } : finished);
    if (result.status === "failed" || !photoName) await this.#recorder.flush();
    return result;
  }

  #photoNameFor({ status, screenshots }: StepResult): string | undefined {
    const { screenshots: mode } = this.#options.project.config.settings.capture;
    const failed = status === "failed";
    const wanted =
      mode === "every-step"
        ? screenshots.length === 0
        : mode === "on-failure" && failed;
    if (!wanted) return undefined;
    return failed ? "failed" : "after";
  }

  #photograph(settle: boolean): Promise<Uint8Array> {
    return withinTime(screenshotTimeoutMs, () =>
      (this.#session as DriverSession).screenshot({
        timeoutMs: screenshotTimeoutMs,
        settleMs: settle ? settleMs : 0,
      }),
    );
  }

  async #attach(
    stepNumber: number,
    { screenshots }: StepResult,
    name: string,
    png: Uint8Array,
    automatic: boolean,
  ): Promise<void> {
    const { images, project } = this.#options;
    const shown = project.secrets.mask(name);
    const path = await images.save(stepNumber, shown, png);
    screenshots.push({ name: shown, path, automatic });
  }

  #open(state?: SessionState): Promise<DriverSession> {
    const { test, project, driver, options } = this.#options;
    return driver.open({
      config: project.config,
      testFile: test.file,
      browser: test.browser,
      headed: options.headed ?? false,
      ...(test.baseUrl ? { baseUrl: test.baseUrl } : {}),
      ...(state === undefined ? {} : { state }),
    });
  }

  async #close(): Promise<string | undefined> {
    try {
      await this.#session?.close();
      return undefined;
    } catch (error) {
      return this.#mask(error);
    }
  }

  #record(result: StepResult): void {
    const { options, test } = this.#options;
    this.#steps.push(result);
    options.events?.emit("stepEnd", result, test);
  }

  #stepAt(index: number): { step: Step; position: StepOrigin } {
    const { steps, positions } = this.#options.test;
    return {
      step: steps[index] as Step,
      position: positions[index] as StepOrigin,
    };
  }

  #skipped(index: number): StepResult {
    return {
      ...this.#stepAt(index),
      status: "skipped",
      durationMs: 0,
      screenshots: [],
    };
  }

  #mask(error: unknown): string {
    return this.#options.project.secrets.mask(messageOf(error));
  }
}
