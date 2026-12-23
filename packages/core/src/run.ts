import type { Step } from "@probevia/schema";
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
}

export interface TestResult {
  file: string;
  name: string;
  status: "passed" | "failed";
  durationMs: number;
  steps: StepResult[];
  error?: string;
}

export interface RunResult {
  status: "passed" | "failed";
  tests: TestResult[];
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

async function executeStep(
  session: DriverSession,
  step: Step,
  timeoutMs: number,
): Promise<void> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`เกินเวลา ${timeoutMs} ms`);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  try {
    await Promise.race([
      session.execute(step, { signal: controller.signal, timeoutMs }),
      expired,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function executeTest(
  test: PreparedTest,
  run: PreparedRun,
  driver: Driver,
): Promise<TestResult> {
  const { config, secrets } = run.project;
  const started = performance.now();
  const steps: StepResult[] = [];
  let failure: string | undefined;
  let session: DriverSession | undefined;
  try {
    session = await driver.open({
      config,
      ...(test.baseUrl ? { baseUrl: test.baseUrl } : {}),
    });
    for (const [index, step] of test.steps.entries()) {
      const position = test.positions[index] as StepPosition;
      if (failure !== undefined) {
        steps.push({ step, position, status: "skipped", durationMs: 0 });
        continue;
      }
      const stepStarted = performance.now();
      try {
        const timeoutMs = timeoutFor(step, config.settings.timeout);
        await executeStep(session, step, timeoutMs);
      } catch (error) {
        failure = secrets.mask(messageOf(error));
      }
      steps.push({
        step,
        position,
        status: failure === undefined ? "passed" : "failed",
        durationMs: performance.now() - stepStarted,
        ...(failure === undefined ? {} : { error: failure }),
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
  return {
    file: test.file,
    name: test.name,
    status: failure === undefined ? "passed" : "failed",
    durationMs: performance.now() - started,
    steps,
    ...(failure === undefined ? {} : { error: failure }),
  };
}

export async function run(
  prepared: PreparedRun,
  driver: Driver,
): Promise<RunResult> {
  const tests: TestResult[] = [];
  for (const test of prepared.tests) {
    tests.push(await executeTest(test, prepared, driver));
  }
  const passed = tests.every((test) => test.status === "passed");
  return { status: passed ? "passed" : "failed", tests };
}
