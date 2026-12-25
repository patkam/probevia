import { join } from "node:path";
import type { SessionReport, Step } from "@probevia/schema";
import type { AssetFolder } from "./asset-folder.js";
import { positionInStack } from "./call-site.js";
import type { ProjectContext } from "./config.js";
import type { HookName } from "./define-test.js";
import { type FilePosition, ProbeviaError } from "./diagnostics.js";
import type { DownloadFolder } from "./download-folder.js";
import type {
  Driver,
  DriverSession,
  SessionOptions,
  SessionRecording,
  SessionState,
} from "./driver.js";
import { parseDuration } from "./duration.js";
import { executeStep, isMockStep } from "./execute-step.js";
import { type ExpandedStep, lastDownloadName } from "./expand.js";
import type { KeptSession } from "./kept-session.js";
import type { PreparedPart, PreparedScript, PreparedTest } from "./prepare.js";
import { createProbe } from "./probe.js";
import type { TestPools } from "./run-pools.js";
import type { RunOptions, StepResult } from "./run-results.js";
import { looksSecret } from "./secrets.js";
import type { StepDebugger } from "./step-debugger.js";
import { StepError } from "./step-error.js";
import { type FinishedStep, StepRecorder } from "./step-recorder.js";
import { StorageDiff } from "./storage-diff.js";
import type { TestMocks } from "./test-mocks.js";
import { asVariables, createUniqueValues } from "./unique-values.js";
import { untilStopped, withinTime } from "./within-time.js";

const screenshotTimeoutMs = 5000;
const settleMs = 500;
const saveStateTimeoutMs = 5000;
const stopCommandMs = 5000;
const readStorageTimeoutMs = 1000;
const previewEveryMs = 500;
const previewTimeoutMs = 1000;

export const stoppedMessage = "หยุด run ก่อนจบ";

export interface AttemptOptions {
  test: PreparedTest;
  project: ProjectContext;
  driver: Driver;
  images: AssetFolder;
  downloads: DownloadFolder;
  options: RunOptions;
  sessions: Map<string, SessionState>;
  pools: TestPools;
  renewing: boolean;
  mocks?: TestMocks;
  recordingDir: string;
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
  stopped?: true;
  browserVersion?: string;
  recording: SessionRecording;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function timeoutFor(step: Step, defaultTimeout: string): number {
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
    "read" in step ||
    "dialog" in step ||
    "download" in step ||
    "wait" in step ||
    isMockStep(step) ||
    ("storage" in step && "expect" in step.storage)
  );
}

export class TestAttempt {
  readonly #options: AttemptOptions;
  readonly #steps: StepResult[] = [];
  readonly #recorder: StepRecorder;
  readonly #unique = createUniqueValues();
  readonly #saved: Record<string, string> = asVariables(this.#unique);
  #resumed: StepResult[] | undefined;
  #stepCount = 0;
  #driverSession: DriverSession | undefined;
  #failure: Failure | undefined;
  #stopped: Failure | undefined;
  #phase: HookName | undefined;
  #cannotOpen = false;
  #session: SessionReport | undefined;
  #uncheckedKey: string | undefined;
  #recording: SessionRecording = {};
  #opened = 0;
  #previewing: Promise<void> | undefined;
  #nextPreview: NodeJS.Timeout | undefined;
  #previewedAt = Number.NEGATIVE_INFINITY;
  readonly #storage: StorageDiff;

  constructor(options: AttemptOptions) {
    this.#options = options;
    this.#storage = new StorageDiff(options.project.secrets);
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
    const { test, sessions, mocks } = this.#options;
    try {
      await mocks?.start();
    } catch (error) {
      this.#cannotOpen = true;
      this.#fail({ message: this.#mask(error) });
    }
    for (const part of test.beforeEach) {
      await this.#runPart(part, "beforeEach");
    }
    await this.#runPart(test, undefined);
    for (const part of test.afterEach) {
      if (!this.#isStopping()) this.#stopped = undefined;
      await this.#runPart(part, "afterEach");
    }
    if (!this.#failure) await this.#options.options.debug?.allPassed();
    await this.#recorder.flush();
    clearTimeout(this.#nextPreview);
    await this.#previewing;
    if (mocks?.problem !== undefined && !this.#isStopping()) {
      this.#failure ??= { message: this.#mask(new Error(mocks.problem)) };
    }
    const wasStopped = this.#failure?.message === stoppedMessage;
    const closeFailure = await this.#close();
    this.#failure ??= closeFailure;
    if (
      this.#failure &&
      !wasStopped &&
      this.#session &&
      this.#uncheckedKey !== undefined
    ) {
      sessions.delete(this.#uncheckedKey);
      return {
        steps: [],
        expiredFlow: this.#session.flow,
        recording: this.#recording,
      };
    }
    const { browserVersion } = this.#driverSession ?? {};
    return {
      steps: this.#steps,
      recording: this.#recording,
      ...(browserVersion === undefined ? {} : { browserVersion }),
      ...(this.#failure ? { failure: this.#failure } : {}),
      ...(wasStopped ? { stopped: true } : {}),
      ...(this.#session ? { session: this.#session } : {}),
    };
  }

  async #runPart(
    part: PreparedPart,
    phase: HookName | undefined,
  ): Promise<void> {
    if (this.#cannotOpen) return;
    this.#phase = phase;
    const { steps, positions, completions, keptSession, script } = part;
    const { debug } = this.#options.options;
    try {
      if (!script) {
        const expanded = steps.map((step, index): ExpandedStep => {
          return {
            step,
            origin: positions[index] as ExpandedStep["origin"],
            ...completions.get(index),
          };
        });
        if (debug) await this.#debugSteps(expanded, part, debug);
        else await this.#runSteps(expanded, keptSession);
      } else if (!this.#stopped) {
        await this.#runScript(script);
      }
    } catch (error) {
      this.#fail(
        this.#isStopping()
          ? { message: stoppedMessage }
          : this.#toFailure(error),
      );
    }
  }

  #isStopping(): boolean {
    return this.#options.options.signal?.aborted ?? false;
  }

  #fail(failure: Failure): void {
    this.#stopped ??= failure;
    this.#failure ??= failure;
  }

  async #runScript({ body, variables, expand }: PreparedScript): Promise<void> {
    const { test, project, pools } = this.#options;
    const { probe, finish } = createProbe({
      test,
      variables: () => ({ ...variables, ...this.#saved }),
      unique: this.#unique,
      env: project.env,
      secrets: project.secrets,
      usePool: (reference) => pools.take(reference),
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
      await untilStopped(
        Promise.resolve(body(probe)),
        this.#options.options.signal,
      );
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
    if (this.#isStopping()) this.#fail({ message: stoppedMessage });
    const kept =
      this.#driverSession || this.#isStopping() ? undefined : keptSession;
    const resumed = kept ? await this.#resume(steps, kept) : 0;
    if (!this.#isStopping()) await this.#openFresh();
    for (const [index, step] of steps.entries()) {
      if (index < resumed) continue;
      this.#stepCount += 1;
      if (this.#isStopping()) this.#fail({ message: stoppedMessage });
      if (this.#stopped) {
        await this.#recorder.flush();
        this.#record(this.#skipped(step));
        continue;
      }
      const result = await this.#perform(step, this.#stepCount);
      if (result.error !== undefined) {
        this.#fail({ message: result.error });
      } else if (result.status === "skipped") {
        this.#fail({ message: stoppedMessage });
      }
      if (kept && !this.#stopped && index + 1 === kept.stepCount) {
        await this.#saveState(kept);
      }
    }
  }

  async #debugSteps(
    steps: readonly ExpandedStep[],
    { fileSteps = [], fileStepCount = 0 }: PreparedPart,
    debug: StepDebugger,
  ): Promise<void> {
    if (!this.#isStopping()) await this.#openFresh();
    for (let index = 0; index < fileStepCount; index += 1) {
      const place = { phase: this.#phase ?? "steps", index } as const;
      const planned = () =>
        debug.changeOf(place) ??
        steps.filter((_, position) => fileSteps[position] === index);
      let group = planned();
      let at = 0;
      let error: string | undefined;
      while (at < group.length) {
        const { step, origin } = group[at] as ExpandedStep;
        await debug.beforeStep({
          ...place,
          step,
          calls: origin.calls,
          isFirst: at === 0,
          ...(error === undefined ? {} : { error }),
        });
        if (at === 0) group = planned();
        const next = group[at];
        if (next && !this.#isStopping()) {
          this.#stepCount += 1;
          ({ error } = await this.#perform(next, this.#stepCount));
          if (error === undefined) at += 1;
        }
        if (this.#isStopping()) {
          this.#fail({ message: stoppedMessage });
          return;
        }
      }
      if (group.length > 0) debug.stepPassed(place);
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
    const saved = await this.#readStorage();
    const results: StepResult[] = [];
    this.#resumed = results;
    for (const [index, step] of steps.entries()) {
      if (index < checksFrom) {
        results.push({
          ...this.#skipped(step),
          reusedSession: true,
          ...(index + 1 === checksFrom ? saved : {}),
        });
        continue;
      }
      const result = await this.#perform(step, index + 1);
      if (result.status === "failed") return undefined;
      if (result.status === "skipped") break;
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
    const { complete, pools: usedPools } = expanded;
    if (!leavesPageAlone(expanded.step)) await this.#recorder.flush();
    const { config, env, secrets } = this.#options.project;
    const session = this.#driverSession as DriverSession;
    const result = this.#skipped(expanded);
    const started = performance.now();
    result.startedAt = Date.now();
    try {
      const { pools, mocks } = this.#options;
      if (usedPools) pools.use(usedPools);
      if (complete) {
        result.step = complete({
          saved: this.#saved,
          readPool: (reference) => pools.read(reference),
        });
      }
      const { step } = result;
      const refusal = this.#options.options.refuseStep?.(step);
      if (refusal !== undefined) throw new Error(refusal);
      const timeoutMs = timeoutFor(step, config.settings.timeout);
      await withinTime(
        timeoutMs,
        (signal) =>
          executeStep(step, session, {
            root: config.root,
            env,
            mocks,
            recordOutput: (output) => {
              result.output = output;
            },
            saveValue: (name, value) => {
              if (looksSecret(name)) secrets.add(name, value);
              this.#saved[name] = value;
              if ("read" in step) result.saved = { name, value };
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
        {
          stop: this.#options.options.signal,
          ...("shell" in step
            ? { graceMs: stopCommandMs, stopGraceMs: stopCommandMs }
            : {}),
        },
      );
      if (mocks?.problem !== undefined) throw new Error(mocks.problem);
      result.status = "passed";
    } catch (error) {
      if (this.#isStopping()) {
        this.#recorder.add({ number, result });
        await this.#recorder.flush();
        return result;
      }
      result.status = "failed";
      result.error = this.#mask(error);
      if (error instanceof StepError && error.problem) {
        result.problem = error.problem;
      }
    }
    result.durationMs = performance.now() - started;
    Object.assign(result, await this.#readStorage());
    const photoName = this.#photoNameFor(result);
    const finished: FinishedStep = { number, result };
    this.#recorder.add(photoName ? { ...finished, photoName } : finished);
    if (result.status === "failed" || !photoName) await this.#recorder.flush();
    if (!photoName) this.#preview();
    return result;
  }

  #preview(): void {
    if (!this.#options.options.events?.listenerCount("preview")) return;
    clearTimeout(this.#nextPreview);
    const now = performance.now();
    const waitMs = this.#previewedAt + previewEveryMs - now;
    if (this.#previewing || waitMs > 0) {
      this.#nextPreview = setTimeout(
        () => this.#preview(),
        this.#previewing ? previewEveryMs : waitMs,
      );
      return;
    }
    this.#previewedAt = now;
    const session = this.#driverSession as DriverSession;
    this.#previewing = withinTime(previewTimeoutMs, () =>
      session.screenshot({ timeoutMs: previewTimeoutMs, settleMs: 0 }),
    )
      .then(
        (png) => this.#showPreview(png),
        () => {},
      )
      .finally(() => {
        this.#previewing = undefined;
      });
  }

  #showPreview(png: Uint8Array): void {
    const { options, test } = this.#options;
    options.events?.emit("preview", png, test);
  }

  async #readStorage(): Promise<Pick<StepResult, "storage">> {
    if (!this.#options.project.config.settings.storage) return {};
    try {
      const snapshot = await withinTime(readStorageTimeoutMs, async () =>
        this.#driverSession?.readStorage?.(),
      );
      return snapshot ? { storage: this.#storage.next(snapshot) } : {};
    } catch {
      return {};
    }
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

  async #photograph(settle: boolean): Promise<Uint8Array> {
    const png = await withinTime(screenshotTimeoutMs, () =>
      (this.#driverSession as DriverSession).screenshot({
        timeoutMs: screenshotTimeoutMs,
        settleMs: settle ? settleMs : 0,
        fullPage: this.#options.project.config.settings.capture.fullPage,
      }),
    );
    this.#showPreview(png);
    return png;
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
    const path = await images.saveScreenshot(stepNumber, shown, png);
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
    const { test, project, driver, options, recordingDir, mocks } =
      this.#options;
    const { capture, network } = project.config.settings;
    this.#opened += 1;
    const { debug } = options;
    const sessionOptions: SessionOptions = {
      config: project.config,
      testFile: test.file,
      browser: test.browser,
      headed: options.headed ?? false,
      ...(test.baseUrl ? { baseUrl: test.baseUrl } : {}),
      ...(state === undefined ? {} : { state }),
      ...(options.refuseNavigation
        ? { refuseNavigation: options.refuseNavigation }
        : {}),
      ...(mocks ? { intercept: mocks } : {}),
      recording: {
        dir: join(recordingDir, String(this.#opened)),
        video: capture.video !== "off",
        network,
      },
    };
    return debug
      ? debug.open(driver, sessionOptions)
      : driver.open(sessionOptions);
  }

  async #close(): Promise<Failure | undefined> {
    const session = this.#driverSession;
    try {
      this.#recording = (await session?.stopRecording?.()) ?? {};
      await session?.close();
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
