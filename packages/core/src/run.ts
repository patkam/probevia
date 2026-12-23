import { testFileName } from "./discover.js";
import { DownloadFolder } from "./download-folder.js";
import type { Driver, SessionState } from "./driver.js";
import type { PreparedRun, PreparedTest } from "./prepare.js";
import {
  createRunFolder,
  type RunFolder,
  removeOldRuns,
  safeFileName,
} from "./run-folder.js";
import type {
  AttemptResult,
  RunOptions,
  RunResult,
  TestResult,
} from "./run-results.js";
import { ScreenshotFolder } from "./screenshot-folder.js";
import { type AttemptOutcome, TestAttempt } from "./test-attempt.js";

interface RunContext {
  run: PreparedRun;
  folder: RunFolder;
  driver: Driver;
  options: RunOptions;
  sessions: Map<string, SessionState>;
}

const statusOf = ({ failure }: AttemptOutcome) =>
  failure === undefined ? "passed" : "failed";

function toAttemptResult(
  outcome: AttemptOutcome,
  startedAt: Date,
  started: number,
): AttemptResult {
  const { failure, steps } = outcome;
  const failed = steps.find(({ status }) => status === "failed");
  const place = failed?.position ?? failure?.at;
  return {
    status: statusOf(outcome),
    startedAt,
    durationMs: performance.now() - started,
    ...(failure === undefined ? {} : { error: failure.message }),
    ...(failure && place
      ? {
          errorAt: {
            file: place.file,
            line: place.line,
            column: place.column,
          },
        }
      : {}),
  };
}

async function executeTest(
  test: PreparedTest,
  testNumber: number,
  { run, folder, driver, options, sessions }: RunContext,
): Promise<TestResult> {
  const { events } = options;
  const startedAt = new Date();
  const started = performance.now();
  const fileName = safeFileName(testFileName(test.file));
  const order = String(testNumber).padStart(2, "0");
  const folderName = `${order}-${fileName}-${test.browser}`;
  const images = new ScreenshotFolder(folder, folderName);
  const downloads = new DownloadFolder(folder, folderName);
  const clearFiles = () => Promise.all([images.clear(), downloads.clear()]);
  const attemptWith = (renewing: boolean) =>
    new TestAttempt({
      test,
      project: run.project,
      driver,
      images,
      downloads,
      options,
      sessions,
      renewing,
    }).execute();
  const attempt = async () => {
    const outcome = await attemptWith(false);
    if (outcome.expiredFlow === undefined) return outcome;
    await clearFiles();
    events?.emit("sessionExpired", outcome.expiredFlow, test);
    return attemptWith(true);
  };
  const { retries } = run.project.config.settings;
  events?.emit("testStart", test);
  let outcome = await attempt();
  const attempts = [toAttemptResult(outcome, startedAt, started)];
  while (outcome.failure && attempts.length <= retries) {
    await clearFiles();
    const failed = attempts.at(-1) as AttemptResult;
    events?.emit("testRetry", failed, attempts.length + 1, retries + 1);
    const retriedAt = new Date();
    const retried = performance.now();
    outcome = await attempt();
    attempts.push(toAttemptResult(outcome, retriedAt, retried));
  }
  const { failure, steps, session } = outcome;
  const result: TestResult = {
    file: test.file,
    name: test.name,
    tags: test.tags,
    browser: test.browser,
    startedAt,
    status: statusOf(outcome),
    durationMs: performance.now() - started,
    steps,
    ...(session === undefined ? {} : { session }),
    ...(failure === undefined ? {} : { error: failure.message }),
    ...(failure?.at === undefined ? {} : { errorAt: failure.at }),
    ...(attempts.length > 1 ? { attempts } : {}),
    ...(attempts.length > 1 && !failure ? { flaky: true } : {}),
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
