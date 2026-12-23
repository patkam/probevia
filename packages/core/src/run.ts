import type { EventEmitter } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Browser, Step } from "@probevia/schema";
import type { Driver, DriverSession, StepContext } from "./driver.js";
import { parseDuration } from "./duration.js";
import type { StepOrigin } from "./expand.js";
import type { PreparedRun, PreparedTest } from "./prepare.js";
import {
  createRunFolder,
  type RunFolder,
  removeOldRuns,
  safeFileName,
} from "./run-folder.js";

export type StepStatus = "passed" | "failed" | "skipped";

export interface Screenshot {
  name: string;
  path: string;
  automatic: boolean;
}

export interface StepResult {
  step: Step;
  position: StepOrigin;
  status: StepStatus;
  durationMs: number;
  error?: string;
  usedFallback?: string;
  screenshots: Screenshot[];
  screenshotError?: string;
}

export interface TestResult {
  file: string;
  name: string;
  tags: string[];
  browser: Browser;
  status: "passed" | "failed";
  startedAt: Date;
  durationMs: number;
  steps: StepResult[];
  error?: string;
}

export interface RunResult {
  id: string;
  dir: string;
  startedAt: Date;
  durationMs: number;
  status: "passed" | "failed";
  tests: TestResult[];
}

export type RunEvents = EventEmitter<{
  testStart: [test: PreparedTest];
  stepEnd: [step: StepResult, test: PreparedTest];
  testEnd: [result: TestResult];
  runEnd: [result: RunResult];
}>;

export interface RunOptions {
  headed?: boolean;
  events?: RunEvents;
}

const graceMs = 500;
const screenshotTimeoutMs = 5000;
const settleMs = 500;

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

async function withinTime<Value>(
  timeoutMs: number,
  action: (signal: AbortSignal) => Promise<Value>,
): Promise<Value> {
  const controller = new AbortController();
  const error = new Error(`เกินเวลา ${timeoutMs} ms`);
  const abortTimer = setTimeout(() => controller.abort(error), timeoutMs);
  let giveUpTimer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    giveUpTimer = setTimeout(() => reject(error), timeoutMs + graceMs);
  });
  try {
    return await Promise.race([action(controller.signal), expired]);
  } finally {
    clearTimeout(abortTimer);
    clearTimeout(giveUpTimer);
  }
}

class ScreenshotFolder {
  readonly #run: RunFolder;
  readonly #path: string;

  constructor(run: RunFolder, name: string) {
    this.#run = run;
    this.#path = `assets/${name}`;
  }

  async save(
    stepNumber: number,
    name: string,
    png: Uint8Array,
  ): Promise<string> {
    const order = String(stepNumber).padStart(2, "0");
    const path = `${this.#path}/${order}-${safeFileName(name)}.png`;
    await mkdir(join(this.#run.dir, this.#path), { recursive: true });
    await writeFile(join(this.#run.dir, path), png);
    return path;
  }
}

async function executeTest(
  test: PreparedTest,
  testNumber: number,
  run: PreparedRun,
  folder: RunFolder,
  driver: Driver,
  { events, headed = false }: RunOptions,
): Promise<TestResult> {
  const { config, secrets } = run.project;
  const { browser } = test;
  const { capture } = config.settings;
  const startedAt = new Date();
  const started = performance.now();
  const fileName = safeFileName(basename(test.file, ".probe.yaml"));
  const order = String(testNumber).padStart(2, "0");
  const images = new ScreenshotFolder(
    folder,
    `${order}-${fileName}-${browser}`,
  );
  const steps: StepResult[] = [];
  const record = (step: StepResult) => {
    steps.push(step);
    events?.emit("stepEnd", step, test);
  };
  events?.emit("testStart", test);
  let failure: string | undefined;
  let session: DriverSession | undefined;
  try {
    session = await driver.open({
      config,
      testFile: test.file,
      browser,
      headed,
      ...(test.baseUrl ? { baseUrl: test.baseUrl } : {}),
    });
    const active = session;
    for (const [index, step] of test.steps.entries()) {
      const position = test.positions[index] as StepOrigin;
      if (failure !== undefined) {
        record({
          step,
          position,
          status: "skipped",
          durationMs: 0,
          screenshots: [],
        });
        continue;
      }
      const stepStarted = performance.now();
      let fallback: string | undefined;
      const screenshots: Screenshot[] = [];
      const attach = async (
        name: string,
        png: Uint8Array,
        automatic: boolean,
      ) => {
        const shown = secrets.mask(name);
        const path = await images.save(index + 1, shown, png);
        screenshots.push({ name: shown, path, automatic });
      };
      const context: Omit<StepContext, "signal" | "timeoutMs"> = {
        usedFallback: (locator) => {
          fallback = locator;
        },
        attachScreenshot: (name, png) => attach(name, png, false),
      };
      try {
        const timeoutMs = timeoutFor(step, config.settings.timeout);
        await withinTime(timeoutMs, (signal) =>
          active.execute(step, { ...context, signal, timeoutMs }),
        );
      } catch (error) {
        failure = secrets.mask(messageOf(error));
      }
      const durationMs = performance.now() - stepStarted;
      const failed = failure !== undefined;
      const wanted =
        capture.screenshots === "every-step"
          ? screenshots.length === 0
          : capture.screenshots === "on-failure" && failed;
      let screenshotError: string | undefined;
      if (wanted) {
        try {
          const png = await withinTime(screenshotTimeoutMs, () =>
            active.screenshot({
              timeoutMs: screenshotTimeoutMs,
              settleMs: failed ? 0 : settleMs,
            }),
          );
          await attach(failed ? "failed" : "after", png, true);
        } catch (error) {
          screenshotError = secrets.mask(messageOf(error));
        }
      }
      record({
        step,
        position,
        status: failure === undefined ? "passed" : "failed",
        durationMs,
        screenshots,
        ...(failure === undefined ? {} : { error: failure }),
        ...(fallback === undefined ? {} : { usedFallback: fallback }),
        ...(screenshotError === undefined ? {} : { screenshotError }),
      });
    }
  } catch (error) {
    failure = secrets.mask(messageOf(error));
  }
  try {
    await session?.close();
  } catch (error) {
    failure ??= secrets.mask(messageOf(error));
  }
  const result: TestResult = {
    file: test.file,
    name: test.name,
    tags: test.tags,
    browser,
    startedAt,
    status: failure === undefined ? "passed" : "failed",
    durationMs: performance.now() - started,
    steps,
    ...(failure === undefined ? {} : { error: failure }),
  };
  events?.emit("testEnd", result);
  return result;
}

export async function run(
  prepared: PreparedRun,
  driver: Driver,
  options: RunOptions = {},
): Promise<RunResult> {
  const { resultsDir, keepRuns } = prepared.project.config.settings;
  const startedAt = new Date();
  const started = performance.now();
  const folder = await createRunFolder(resultsDir, startedAt);
  const tests: TestResult[] = [];
  for (const [index, test] of prepared.tests.entries()) {
    tests.push(
      await executeTest(test, index + 1, prepared, folder, driver, options),
    );
  }
  await removeOldRuns(resultsDir, keepRuns, folder.id);
  const passed = tests.every((test) => test.status === "passed");
  const result: RunResult = {
    ...folder,
    startedAt,
    durationMs: performance.now() - started,
    status: passed ? "passed" : "failed",
    tests,
  };
  options.events?.emit("runEnd", result);
  return result;
}
