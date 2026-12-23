import { basename } from "node:path";
import type { Driver, SessionState } from "./driver.js";
import type { PreparedRun, PreparedTest } from "./prepare.js";
import {
  createRunFolder,
  type RunFolder,
  removeOldRuns,
  safeFileName,
} from "./run-folder.js";
import type { RunOptions, RunResult, TestResult } from "./run-results.js";
import { ScreenshotFolder } from "./screenshot-folder.js";
import { TestAttempt } from "./test-attempt.js";

interface RunContext {
  run: PreparedRun;
  folder: RunFolder;
  driver: Driver;
  options: RunOptions;
  sessions: Map<string, SessionState>;
}

function sessionKeyOf({ browser, keptSession }: PreparedTest) {
  return keptSession && `${browser} ${keptSession.key}`;
}

async function executeTest(
  test: PreparedTest,
  testNumber: number,
  { run, folder, driver, options, sessions }: RunContext,
): Promise<TestResult> {
  const { events } = options;
  const startedAt = new Date();
  const started = performance.now();
  const fileName = safeFileName(basename(test.file, ".probe.yaml"));
  const order = String(testNumber).padStart(2, "0");
  const images = new ScreenshotFolder(
    folder,
    `${order}-${fileName}-${test.browser}`,
  );
  const key = sessionKeyOf(test);
  const attempt = async (state?: SessionState) => {
    const outcome = await new TestAttempt({
      test,
      project: run.project,
      driver,
      images,
      options,
      state,
    }).execute();
    if (key !== undefined && outcome.savedState !== undefined) {
      sessions.set(key, outcome.savedState);
    }
    return outcome;
  };
  events?.emit("testStart", test);
  const kept = key === undefined ? undefined : sessions.get(key);
  let outcome = await attempt(kept);
  const expired = key !== undefined && outcome.sessionExpired;
  if (expired) {
    sessions.delete(key);
    await images.clear();
    events?.emit("sessionExpired", test);
    outcome = await attempt();
  }
  const { failure, steps, savedState } = outcome;
  const state =
    kept !== undefined && !expired
      ? "reused"
      : savedState === undefined
        ? undefined
        : expired
          ? "renewed"
          : "created";
  const result: TestResult = {
    file: test.file,
    name: test.name,
    tags: test.tags,
    browser: test.browser,
    startedAt,
    status: failure === undefined ? "passed" : "failed",
    durationMs: performance.now() - started,
    steps,
    ...(test.keptSession && state
      ? { session: { flow: test.keptSession.flow, state } }
      : {}),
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
  options.events?.emit("runStart", folder);
  const context: RunContext = {
    run: prepared,
    folder,
    driver,
    options,
    sessions: new Map(),
  };
  const tests: TestResult[] = [];
  for (const [index, test] of prepared.tests.entries()) {
    tests.push(await executeTest(test, index + 1, context));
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
