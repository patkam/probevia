import type { Step } from "@probevia/schema";
import type { ProjectContext } from "./config.js";
import type { Driver, DriverSession, SessionState } from "./driver.js";
import { parseDuration } from "./duration.js";
import type { StepOrigin } from "./expand.js";
import type { PreparedTest } from "./prepare.js";
import type { RunOptions, Screenshot, StepResult } from "./run-results.js";
import type { ScreenshotFolder } from "./screenshot-folder.js";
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

export class TestAttempt {
  readonly #options: AttemptOptions;
  readonly #steps: StepResult[] = [];
  #session: DriverSession | undefined;
  #failure: string | undefined;
  #savedState: SessionState | undefined;

  constructor(options: AttemptOptions) {
    this.#options = options;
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
    for (let index = 0; index < stepCount; index += 1) {
      if (index < checksFrom) {
        results.push({ ...this.#skipped(index), reusedSession: true });
        continue;
      }
      const result = await this.#perform(index);
      if (result.status === "failed") return undefined;
      results.push(result);
    }
    return results;
  }

  async #runStep(index: number): Promise<void> {
    if (this.#failure !== undefined) {
      this.#record(this.#skipped(index));
      return;
    }
    const result = await this.#perform(index);
    this.#failure = result.error;
    this.#record(result);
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
    const { images, project } = this.#options;
    const { config, secrets } = project;
    const session = this.#session as DriverSession;
    const { step, position } = this.#stepAt(index);
    const started = performance.now();
    const screenshots: Screenshot[] = [];
    let fallback: string | undefined;
    let failure: string | undefined;
    const attach = async (
      name: string,
      png: Uint8Array,
      automatic: boolean,
    ) => {
      const shown = secrets.mask(name);
      const path = await images.save(index + 1, shown, png);
      screenshots.push({ name: shown, path, automatic });
    };
    try {
      const timeoutMs = timeoutFor(step, config.settings.timeout);
      await withinTime(timeoutMs, (signal) =>
        session.execute(step, {
          signal,
          timeoutMs,
          usedFallback: (locator) => {
            fallback = locator;
          },
          attachScreenshot: (name, png) => attach(name, png, false),
        }),
      );
    } catch (error) {
      failure = this.#mask(error);
    }
    const durationMs = performance.now() - started;
    const failed = failure !== undefined;
    const screenshotError = await this.#automaticScreenshot(
      failed,
      screenshots.length > 0,
      (name, png) => attach(name, png, true),
    );
    return {
      step,
      position,
      status: failed ? "failed" : "passed",
      durationMs,
      screenshots,
      ...(failure === undefined ? {} : { error: failure }),
      ...(fallback === undefined ? {} : { usedFallback: fallback }),
      ...(screenshotError === undefined ? {} : { screenshotError }),
    };
  }

  async #automaticScreenshot(
    failed: boolean,
    alreadyTaken: boolean,
    attach: (name: string, png: Uint8Array) => Promise<void>,
  ): Promise<string | undefined> {
    const { screenshots: mode } = this.#options.project.config.settings.capture;
    const wanted =
      mode === "every-step" ? !alreadyTaken : mode === "on-failure" && failed;
    if (!wanted) return undefined;
    try {
      const png = await withinTime(screenshotTimeoutMs, () =>
        (this.#session as DriverSession).screenshot({
          timeoutMs: screenshotTimeoutMs,
          settleMs: failed ? 0 : settleMs,
        }),
      );
      await attach(failed ? "failed" : "after", png);
      return undefined;
    } catch (error) {
      return this.#mask(error);
    }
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
