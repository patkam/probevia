import type { SessionReport, Step } from "@probevia/schema";
import { positionInStack } from "./call-site.js";
import type { ProjectContext } from "./config.js";
import type { HookName } from "./define-test.js";
import { type FilePosition, ProbeviaError } from "./diagnostics.js";
import type { DownloadFolder } from "./download-folder.js";
import type { Driver, DriverSession, SessionState } from "./driver.js";
import { parseDuration } from "./duration.js";
import { executeStep } from "./execute-step.js";
import { type ExpandedStep, lastDownloadName } from "./expand.js";
import type { KeptSession } from "./kept-session.js";
import type { PreparedPart, PreparedScript, PreparedTest } from "./prepare.js";
import { createProbe } from "./probe.js";
import type { RunOptions, StepResult } from "./run-results.js";
import type { ScreenshotFolder } from "./screenshot-folder.js";
import { looksSecret } from "./secrets.js";
import { type FinishedStep, StepRecorder } from "./step-recorder.js";
import { withinTime } from "./within-time.js";

const screenshotTimeoutMs = 5000;
const settleMs = 500;
const saveStateTimeoutMs = 5000;
const stopCommandMs = 5000;

export interface AttemptOptions {
  test: PreparedTest;
  project: ProjectContext;
  driver: Driver;
  images: ScreenshotFolder;
  downloads: DownloadFolder;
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

function leavesPageAlone(step: Step): boolean {
  return (
    "expect" in step ||
    "file" in step ||
    "download" in step ||
    "wait" in step ||
    ("storage" in step && "expect" in step.storage)
  );
}

export class TestAttempt {
  readonly #options: AttemptOptions;
  readonly #steps: StepResult[] = [];
  readonly #recorder: StepRecorder;
  readonly #saved: Record<string, string> = {};
  #resumed: StepResult[] | undefined;
  #stepCount = 0;
  #driverSession: DriverSession | undefined;
  #failure: Failure | undefined;
  #stopped: Failure | undefined;
  #phase: HookName | undefined;
  #cannotOpen = false;
  #session: SessionReport | undefined;
  #uncheckedKey: string | undefined;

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
    const { test, sessions } = this.#options;
    for (const part of test.beforeEach) {
      await this.#runPart(part, "beforeEach");
    }
    await this.#runPart(test, undefined);
    for (const part of test.afterEach) {
      this.#stopped = undefined;
      await this.#runPart(part, "afterEach");
    }
    await this.#recorder.flush();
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

  async #runPart(
    { steps, positions, completions, keptSession, script }: PreparedPart,
    phase: HookName | undefined,
  ): Promise<void> {
    if (this.#cannotOpen) return;
    this.#phase = phase;
    try {
      if (!script) {
        const expanded = steps.map((step, index): ExpandedStep => {
          const complete = completions.get(index);
          return {
            step,
            origin: positions[index] as ExpandedStep["origin"],
            ...(complete ? { complete } : {}),
          };
        });
        await this.#runSteps(expanded, keptSession);
      } else if (!this.#stopped) {
        await this.#runScript(script);
      }
    } catch (error) {
      this.#fail(this.#toFailure(error));
    }
  }

  #fail(failure: Failure): void {
    this.#stopped ??= failure;
    this.#failure ??= failure;
  }

  async #runScript({ body, variables, expand }: PreparedScript): Promise<void> {
    const { test, project } = this.#options;
    const { probe, finish } = createProbe({
      test,
      variables: () => ({ ...variables, ...this.#saved }),
      env: project.env,
      secrets: project.secrets,
      runStep: async (step, position) => {
        if (!this.#stopped) {
          try {
            const { steps, keptSession } = expand(step, position);
            await this.#runSteps(steps, keptSession);
          } catch (error) {
            this.#fail(this.#toFailure(error));
          }
        }
        if (this.#stopped) throw new Error(this.#stopped.message);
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
    await this.#openFresh();
    for (const [index, step] of steps.entries()) {
      if (index < resumed) continue;
      this.#stepCount += 1;
      if (this.#stopped) {
        await this.#recorder.flush();
        this.#record(this.#skipped(step));
        continue;
      }
      const result = await this.#perform(step, this.#stepCount);
      if (result.error !== undefined) {
        this.#fail({ message: result.error });
      }
      if (kept && !this.#stopped && index + 1 === kept.stepCount) {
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
    this.#resumed = undefined;
    if (results) {
      this.#session = { flow, state: "reused" };
      if (checksFrom === stepCount) this.#uncheckedKey = sessionKey;
      for (const result of results) this.#record(result);
      this.#stepCount += stepCount;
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
    this.#resumed = results;
    for (const [index, step] of steps.entries()) {
      if (index < checksFrom) {
        results.push({ ...this.#skipped(step), reusedSession: true });
        continue;
      }
      const result = await this.#perform(step, index + 1);
      if (result.status === "failed") return undefined;
    }
    await this.#recorder.flush();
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

  async #perform(expanded: ExpandedStep, number: number): Promise<StepResult> {
    const { complete } = expanded;
    if (!leavesPageAlone(expanded.step)) await this.#recorder.flush();
    const { config, env, secrets } = this.#options.project;
    const session = this.#driverSession as DriverSession;
    const result = this.#skipped(expanded);
    const started = performance.now();
    try {
      if (complete) result.step = complete(this.#saved);
      const { step } = result;
      const timeoutMs = timeoutFor(step, config.settings.timeout);
      await withinTime(
        timeoutMs,
        (signal) =>
          executeStep(step, session, {
            root: config.root,
            env,
            recordOutput: (output) => {
              result.output = output;
            },
            saveValue: (name, value) => {
              if (looksSecret(name)) secrets.add(name, value);
              this.#saved[name] = value;
            },
            signal,
            timeoutMs,
            usedFallback: (locator) => {
              result.usedFallback = locator;
            },
            attachScreenshot: (name, png) =>
              this.#attach(number, result, name, png, false),
            saveDownload: (name, save) =>
              this.#saveDownload(number, result, name, save),
          }),
        "shell" in step ? stopCommandMs : undefined,
      );
      result.status = "passed";
    } catch (error) {
      result.status = "failed";
      result.error = this.#mask(error);
    }
    result.durationMs = performance.now() - started;
    const photoName = this.#photoNameFor(result);
    const finished: FinishedStep = { number, result };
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
      (this.#driverSession as DriverSession).screenshot({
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

  async #saveDownload(
    stepNumber: number,
    result: StepResult,
    name: string,
    save: (file: string) => Promise<void>,
  ): Promise<void> {
    const { downloads, project } = this.#options;
    const shown = project.secrets.mask(name);
    const { file, ...saved } = await downloads.save(stepNumber, shown, save);
    result.downloads = [...(result.downloads ?? []), saved];
    this.#saved[lastDownloadName] = file;
  }

  async #openFresh(): Promise<void> {
    if (this.#driverSession) return;
    try {
      this.#driverSession = await this.#open();
    } catch (error) {
      this.#cannotOpen = true;
      throw error;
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
      ...this.#phaseField(),
      position: origin,
      status: "skipped",
      durationMs: 0,
      screenshots: [],
    };
  }

  #phaseField(): Pick<StepResult, "phase"> {
    return this.#phase === undefined ? {} : { phase: this.#phase };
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
