import { rmSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AssetFolder } from "./asset-folder.js";
import { findFfmpeg } from "./convert-video.js";
import { testFileName } from "./discover.js";
import { DownloadFolder } from "./download-folder.js";
import type { Driver, SessionState } from "./driver.js";
import { readGitState } from "./git-state.js";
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
import { saveRecording } from "./save-recording.js";
import { type AttemptOutcome, TestAttempt } from "./test-attempt.js";

interface RunContext {
  run: PreparedRun;
  folder: RunFolder;
  driver: Driver;
  options: RunOptions;
  sessions: Map<string, SessionState>;
  recordingDir: string;
  ffmpeg: readonly string[];
  warn(message: string): void;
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
  context: RunContext,
): Promise<TestResult> {
  const { run, folder, driver, options, sessions } = context;
  const { events } = options;
  const startedAt = new Date();
  const started = performance.now();
  const fileName = safeFileName(testFileName(test.file));
  const order = String(testNumber).padStart(2, "0");
  const folderName = `${order}-${fileName}-${test.browser}`;
  const images = new AssetFolder(folder, folderName);
  const downloads = new DownloadFolder(folder, folderName);
  const clearFiles = () => Promise.all([images.clear(), downloads.clear()]);
  let opened = 0;
  const attemptWith = (renewing: boolean) => {
    opened += 1;
    return new TestAttempt({
      test,
      project: run.project,
      driver,
      images,
      downloads,
      options,
      sessions,
      renewing,
      recordingDir: join(context.recordingDir, `${order}-${opened}`),
    }).execute();
  };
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
  while (outcome.failure && !outcome.stopped && attempts.length <= retries) {
    await clearFiles();
    const failed = attempts.at(-1) as AttemptResult;
    events?.emit("testRetry", failed, attempts.length + 1, retries + 1);
    const retriedAt = new Date();
    const retried = performance.now();
    outcome = await attempt();
    attempts.push(toAttemptResult(outcome, retriedAt, retried));
  }
  const { failure, session, browserVersion } = outcome;
  const durationMs = performance.now() - started;
  const { steps, ...recording } = await saveRecording(outcome, {
    project: run.project,
    images,
    ffmpeg: context.ffmpeg,
    warn: context.warn,
  });
  const result: TestResult = {
    file: test.file,
    name: test.name,
    tags: test.tags,
    browser: test.browser,
    ...(browserVersion === undefined ? {} : { browserVersion }),
    ...(test.row ? { row: test.row } : {}),
    startedAt,
    status: statusOf(outcome),
    durationMs,
    steps,
    ...recording,
    ...(session === undefined ? {} : { session }),
    ...(failure === undefined ? {} : { error: failure.message }),
    ...(failure?.at === undefined ? {} : { errorAt: failure.at }),
    ...(attempts.length > 1 ? { attempts } : {}),
    ...(attempts.length > 1 && !failure ? { flaky: true } : {}),
    ...(outcome.stopped ? { stopped: true } : {}),
  };
  events?.emit("testEnd", result);
  return result;
}

export async function run(
  prepared: PreparedRun,
  driver: Driver,
  options: RunOptions = {},
): Promise<RunResult> {
  const { resultsDir, keepRuns, capture } = prepared.project.config.settings;
  const startedAt = new Date();
  const started = performance.now();
  const folder = await createRunFolder(resultsDir, startedAt);
  options.events?.emit("runStart", folder);
  const git = await readGitState(prepared.project.config.root, process.env);
  const recordingDir = await mkdtemp(join(tmpdir(), "probevia-recording-"));
  const removeRecordings = () => {
    try {
      rmSync(recordingDir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      return;
    }
  };
  process.once("exit", removeRecordings);
  const warned = new Set<string>();
  const context: RunContext = {
    run: prepared,
    folder,
    driver,
    options,
    sessions: new Map(),
    recordingDir,
    ffmpeg: capture.video === "off" ? [] : await findFfmpeg(),
    warn: (message) => {
      if (warned.has(message)) return;
      warned.add(message);
      options.events?.emit("warning", message);
    },
  };
  const tests: TestResult[] = [];
  try {
    for (const [index, test] of prepared.tests.entries()) {
      if (options.signal?.aborted) break;
      tests.push(await executeTest(test, index + 1, context));
    }
  } finally {
    await rm(recordingDir, { recursive: true, force: true, maxRetries: 3 });
    process.off("exit", removeRecordings);
  }
  await removeOldRuns(resultsDir, keepRuns, folder.dir);
  const stopped =
    tests.length < prepared.tests.length ||
    tests.some((test) => test.stopped === true);
  const passed = !stopped && tests.every(({ status }) => status === "passed");
  const result: RunResult = {
    ...folder,
    ...(options.source === undefined ? {} : { source: options.source }),
    ...(git === undefined ? {} : { git }),
    startedAt,
    durationMs: performance.now() - started,
    status: passed ? "passed" : "failed",
    ...(stopped ? { stopped: true } : {}),
    tests,
  };
  options.events?.emit("runEnd", result);
  return result;
}
