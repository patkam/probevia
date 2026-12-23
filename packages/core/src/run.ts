import type { EventEmitter } from "node:events";
import type { Browser, Step } from "@probevia/schema";
import type { Driver, DriverSession } from "./driver.js";
import { parseDuration } from "./duration.js";
import type { PreparedRun, PreparedTest, StepPosition } from "./prepare.js";

export type StepStatus = "passed" | "failed" | "skipped";

export interface StepResult {
  step: Step;
  position: StepPosition;
  status: StepStatus;
  durationMs: number;
  error?: string;
  usedFallback?: string;
}

export interface TestResult {
  file: string;
  name: string;
  browser: Browser;
  status: "passed" | "failed";
  durationMs: number;
  steps: StepResult[];
  error?: string;
}

export interface RunResult {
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

async function executeStep(
  session: DriverSession,
  step: Step,
  timeoutMs: number,
  usedFallback: (locator: string) => void,
): Promise<void> {
  const controller = new AbortController();
  const error = new Error(`เกินเวลา ${timeoutMs} ms`);
  const abortTimer = setTimeout(() => controller.abort(error), timeoutMs);
  let giveUpTimer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    giveUpTimer = setTimeout(() => reject(error), timeoutMs + graceMs);
  });
  try {
    await Promise.race([
      session.execute(step, {
        signal: controller.signal,
        timeoutMs,
        usedFallback,
      }),
      expired,
    ]);
  } finally {
    clearTimeout(abortTimer);
    clearTimeout(giveUpTimer);
  }
}

async function executeTest(
  test: PreparedTest,
  run: PreparedRun,
  driver: Driver,
  { events, headed = false }: RunOptions,
): Promise<TestResult> {
  const { config, secrets } = run.project;
  const started = performance.now();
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
      browser: test.browser,
      headed,
      ...(test.baseUrl ? { baseUrl: test.baseUrl } : {}),
    });
    for (const [index, step] of test.steps.entries()) {
      const position = test.positions[index] as StepPosition;
      if (failure !== undefined) {
        record({ step, position, status: "skipped", durationMs: 0 });
        continue;
      }
      const stepStarted = performance.now();
      let fallback: string | undefined;
      try {
        const timeoutMs = timeoutFor(step, config.settings.timeout);
        await executeStep(session, step, timeoutMs, (locator) => {
          fallback = locator;
        });
      } catch (error) {
        failure = secrets.mask(messageOf(error));
      }
      record({
        step,
        position,
        status: failure === undefined ? "passed" : "failed",
        durationMs: performance.now() - stepStarted,
        ...(failure === undefined ? {} : { error: failure }),
        ...(fallback === undefined ? {} : { usedFallback: fallback }),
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
    browser: test.browser,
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
  const tests: TestResult[] = [];
  for (const test of prepared.tests) {
    tests.push(await executeTest(test, prepared, driver, options));
  }
  const passed = tests.every((test) => test.status === "passed");
  const result: RunResult = { status: passed ? "passed" : "failed", tests };
  options.events?.emit("runEnd", result);
  return result;
}
