import type { SessionReport, Step } from "@probevia/schema";
import { positionInStack } from "./call-site.js";
import type { ProjectContext } from "./config.js";
import { type FilePosition, ProbeviaError } from "./diagnostics.js";
import type { Driver, DriverSession, SessionState } from "./driver.js";
import { parseDuration } from "./duration.js";
import type { ExpandedStep } from "./expand.js";
import type { KeptSession } from "./kept-session.js";
import type { PreparedScript, PreparedTest } from "./prepare.js";
import { createProbe } from "./probe.js";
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
  sessions: Map<string, SessionState>;
  renewing: boolean;
}

export interface Failure {
  message: string;
  at?: FilePosition;
}

export interface AttemptOutcome {
  steps: StepResult[];
  failure?: Failure;
  session?: SessionReport;
  expiredFlow?: string;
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
  #driverSession: DriverSession | undefined;
  #failure: Failure | undefined;
  #session: SessionReport | undefined;
  #uncheckedKey: string | undefined;

  constructor(options: AttemptOptions) {
    this.#options = options;
  }

  async execute(): Promise<AttemptOutcome> {
    const { test, sessions } = this.#options;
    try {
      if (test.script) {
        await this.#runScript(test.script);
      } else {
        const steps = test.steps.map((step, index) => ({
          step,
          origin: test.positions[index] as ExpandedStep["origin"],
        }));
        await this.#runSteps(steps, test.keptSession);
      }
    } catch (error) {
      this.#failure ??= this.#toFailure(error);
    }
    const closeFailure = await this.#close();
    this.#failure ??= closeFailure;
    if (this.#failure && this.#session && this.#uncheckedKey !== undefined) {
      sessions.delete(this.#uncheckedKey);
      return { steps: [], expiredFlow: this.#session.flow };
    }
    return {
      steps: this.#steps,
      ...(this.#failure ? { failure: this.#failure } : {}),
      ...(this.#session ? { session: this.#session } : {}),
    };
  }

  async #runScript({ body, variables, expand }: PreparedScript): Promise<void> {
    const { test, project } = this.#options;
    const { probe, finish } = createProbe({
      test,
      variables,
      env: project.env,
      secrets: project.secrets,
      runStep: async (step, position) => {
        if (!this.#failure) {
          try {
            const { steps, keptSession } = expand(step, position);
            await this.#runSteps(steps, keptSession);
          } catch (error) {
            this.#failure = this.#toFailure(error);
          }
        }
        if (this.#failure) throw new Error(this.#failure.message);
      },
    });
    try {
      await body(probe);
    } catch (error) {
      await finish();
      throw error;
    }
    await finish();
  }

  async #runSteps(
    steps: readonly ExpandedStep[],
    keptSession: KeptSession | undefined,
  ): Promise<void> {
    const kept = this.#driverSession ? undefined : keptSession;
    const resumed = kept ? await this.#resume(steps, kept) : 0;
    this.#driverSession ??= await this.#open();
    for (const [index, step] of steps.entries()) {
      if (index < resumed) continue;
      if (this.#failure) {
        this.#record(this.#skipped(step));
        continue;
      }
      const result = await this.#perform(step, this.#steps.length + 1);
      if (result.error !== undefined) {
        this.#failure = { message: result.error };
      }
      this.#record(result);
      if (kept && !this.#failure && index + 1 === kept.stepCount) {
        await this.#saveState(kept);
      }
    }
  }

  async #resume(
    steps: readonly ExpandedStep[],
    { flow, key, stepCount, checksFrom }: KeptSession,
  ): Promise<number> {
    const { sessions, images, options, test, renewing } = this.#options;
    const sessionKey = this.#sessionKey(key);
    const state = sessions.get(sessionKey);
    if (state === undefined) {
      if (renewing) this.#session = { flow, state: "renewed" };
      return 0;
    }
    const results = await this.#checkSession(
      state,
      steps.slice(0, stepCount),
      checksFrom,
    );
    if (results) {
      this.#session = { flow, state: "reused" };
      if (checksFrom === stepCount) this.#uncheckedKey = sessionKey;
      for (const result of results) this.#record(result);
      return stepCount;
    }
    sessions.delete(sessionKey);
    await this.#close();
    this.#driverSession = undefined;
    await images.clear();
    this.#session = { flow, state: "renewed" };
    options.events?.emit("sessionExpired", flow, test);
    return 0;
  }

  async #checkSession(
    state: SessionState,
    steps: readonly ExpandedStep[],
    checksFrom: number,
  ): Promise<StepResult[] | undefined> {
    try {
      this.#driverSession = await this.#open(state);
    } catch {
      return undefined;
    }
    const results: StepResult[] = [];
    for (const [index, step] of steps.entries()) {
      if (index < checksFrom) {
        results.push({ ...this.#skipped(step), reusedSession: true });
        continue;
      }
      const result = await this.#perform(step, index + 1);
      if (result.status === "failed") return undefined;
      results.push(result);
    }
    return results;
  }

  async #saveState({ flow, key }: KeptSession): Promise<void> {
    try {
      const state = await withinTime(saveStateTimeoutMs, async () =>
        this.#driverSession?.saveState?.(),
      );
      if (state === undefined) return;
      this.#options.sessions.set(this.#sessionKey(key), state);
      this.#session ??= { flow, state: "created" };
    } catch {
      return;
    }
  }

  #sessionKey(key: string): string {
    return `${this.#options.test.browser} ${key}`;
  }

  async #perform(
    { step, origin }: ExpandedStep,
    stepNumber: number,
  ): Promise<StepResult> {
    const { images, project } = this.#options;
    const { config, secrets } = project;
    const session = this.#driverSession as DriverSession;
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
      const path = await images.save(stepNumber, shown, png);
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
      position: origin,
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
        (this.#driverSession as DriverSession).screenshot({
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

  async #close(): Promise<Failure | undefined> {
    try {
      await this.#driverSession?.close();
      return undefined;
    } catch (error) {
      return { message: this.#mask(error) };
    }
  }

  #record(result: StepResult): void {
    const { options, test } = this.#options;
    this.#steps.push(result);
    options.events?.emit("stepEnd", result, test);
  }

  #skipped({ step, origin }: ExpandedStep): StepResult {
    return {
      step,
      position: origin,
      status: "skipped",
      durationMs: 0,
      screenshots: [],
    };
  }

  #toFailure(error: unknown): Failure {
    if (error instanceof ProbeviaError) {
      const [{ file, line, column } = {}] = error.diagnostics;
      const message = error.diagnostics.map((item) => item.message).join("\n");
      return {
        message: this.#options.project.secrets.mask(message),
        ...(file !== undefined && line !== undefined && column !== undefined
          ? { at: { file, line, column } }
          : {}),
      };
    }
    const at = error instanceof Error && positionInStack(error.stack);
    return { message: this.#mask(error), ...(at ? { at } : {}) };
  }

  #mask(error: unknown): string {
    return this.#options.project.secrets.mask(messageOf(error));
  }
}
