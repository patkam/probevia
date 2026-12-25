import { rmSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MockUse } from "@probevia/schema";
import { AssetFolder } from "./asset-folder.js";
import type { ResolvedSettings } from "./config.js";
import { findFfmpeg } from "./convert-video.js";
import { testFileName } from "./discover.js";
import { DownloadFolder } from "./download-folder.js";
import type { Driver, SessionState } from "./driver.js";
import { safeFileName } from "./file-names.js";
import { readGitState } from "./git-state.js";
import { MockviaRun } from "./mockvia-run.js";
import type { PreparedRun, PreparedTest } from "./prepare.js";
import {
  createRunFolder,
  type RunFolder,
  removeOldRuns,
} from "./run-folder.js";
import { RunPools, TestPools } from "./run-pools.js";
import type {
  AttemptResult,
  RunOptions,
  RunResult,
  TestResult,
} from "./run-results.js";
import { saveRecording } from "./save-recording.js";
import type { StepDebugger } from "./step-debugger.js";
import { type AttemptOutcome, TestAttempt } from "./test-attempt.js";

interface RunContext {
  run: PreparedRun;
  folder: RunFolder;
  driver: Driver;
  options: RunOptions;
  sessions: Map<string, SessionState>;
  pools: RunPools;
  mockvia: MockviaRun | undefined;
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

const noRowForRetry = "ไม่ได้ run ซ้ำครบทุกรอบ เพราะไม่เหลือแถวว่างในข้อมูลใช้ครั้งเดียว";

async function executeTest(
  test: PreparedTest,
  testNumber: number,
  context: RunContext,
): Promise<TestResult> {
  const pools = new TestPools(context.pools, test);
  try {
    pools.reserve();
    const result = await runAttempts(test, testNumber, context, pools);
    const used = pools.finish();
    if (used.length > 0) result.pools = used;
    context.options.events?.emit("testEnd", result);
    return result;
  } finally {
    pools.finish();
  }
}

async function runAttempts(
  test: PreparedTest,
  testNumber: number,
  context: RunContext,
  pools: TestPools,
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
  let mockUse: MockUse | undefined;
  const blocked = context.mockvia?.problemWith(test);
  const attemptWith = async (renewing: boolean): Promise<AttemptOutcome> => {
    if (blocked) return { steps: [], failure: blocked, recording: {} };
    opened += 1;
    const mocks = context.mockvia?.mocksOf(test);
    const outcome = await new TestAttempt({
      test,
      project: run.project,
      driver,
      images,
      downloads,
      options,
      sessions,
      pools,
      renewing,
      ...(mocks ? { mocks } : {}),
      recordingDir: join(context.recordingDir, `${order}-${opened}`),
    }).execute();
    try {
      mockUse = await mocks?.finish();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      outcome.failure ??= { message };
    }
    return outcome;
  };
  const attempt = async () => {
    const outcome = await attemptWith(false);
    if (outcome.expiredFlow === undefined) return outcome;
    await clearFiles();
    pools.renew();
    events?.emit("sessionExpired", outcome.expiredFlow, test);
    return attemptWith(true);
  };
  const { retries } = run.project.config.settings;
  events?.emit("testStart", test);
  let outcome = await attempt();
  const attempts = [toAttemptResult(outcome, startedAt, started)];
  while (
    outcome.failure &&
    !blocked &&
    !outcome.stopped &&
    attempts.length <= retries
  ) {
    if (!pools.renew()) {
      context.warn(noRowForRetry);
      break;
    }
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
    ...(mockUse === undefined ? {} : { mockvia: mockUse }),
    ...(failure === undefined ? {} : { error: failure.message }),
    ...(failure?.at === undefined ? {} : { errorAt: failure.at }),
    ...(attempts.length > 1 ? { attempts } : {}),
    ...(attempts.length > 1 && !failure ? { flaky: true } : {}),
    ...(outcome.stopped ? { stopped: true } : {}),
  };
  if (mockUse && result.status === "passed") {
    context.mockvia?.warnAboutStale(test.name, mockUse);
  }
  return result;
}

export async function run(
  prepared: PreparedRun,
  driver: Driver,
  options: RunOptions = {},
): Promise<RunResult> {
  const pools = await RunPools.open(
    prepared.project,
    prepared.pools,
    prepared.tests,
  );
  try {
    return await runTests(prepared, driver, options, pools);
  } finally {
    pools.close();
  }
}

export async function debugTest(
  prepared: PreparedRun,
  driver: Driver,
  debug: StepDebugger,
): Promise<{ error?: string }> {
  const { config } = prepared.project;
  const settings: ResolvedSettings = {
    ...config.settings,
    capture: { ...config.settings.capture, screenshots: "off", video: "off" },
    network: false,
    storage: false,
    retries: 0,
  };
  try {
    const { tests } = await run(
      {
        ...prepared,
        project: { ...prepared.project, config: { ...config, settings } },
        tests: [debug.test],
      },
      driver,
      { debug, signal: debug.signal },
    );
    const [{ error, stopped = false } = {}] = tests;
    return error === undefined || stopped ? {} : { error };
  } finally {
    debug.ended();
  }
}

async function runTests(
  prepared: PreparedRun,
  driver: Driver,
  options: RunOptions,
  pools: RunPools,
): Promise<RunResult> {
  const { resultsDir, keepRuns, capture } = prepared.project.config.settings;
  const startedAt = new Date();
  const started = performance.now();
  const folder = await createRunFolder(resultsDir, startedAt);
  pools.begin(folder.id);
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
  const warn = (message: string) => {
    if (warned.has(message)) return;
    warned.add(message);
    options.events?.emit("warning", message);
  };
  const mockvia = await MockviaRun.open(prepared, {
    coverage: !options.debug,
    warn,
  });
  const context: RunContext = {
    run: prepared,
    folder,
    driver,
    options,
    sessions: new Map(),
    pools,
    recordingDir,
    ffmpeg: capture.video === "off" ? [] : await findFfmpeg(),
    mockvia,
    warn,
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
  if (options.debug) {
    await rm(folder.dir, { recursive: true, force: true, maxRetries: 3 });
  } else {
    await removeOldRuns(resultsDir, keepRuns, folder.dir);
  }
  const stopped =
    tests.length < prepared.tests.length ||
    tests.some((test) => test.stopped === true);
  const mockReport = await mockvia?.report(stopped);
  const passed = !stopped && tests.every(({ status }) => status === "passed");
  const result: RunResult = {
    ...folder,
    ...(options.source === undefined ? {} : { source: options.source }),
    ...(git === undefined ? {} : { git }),
    startedAt,
    durationMs: performance.now() - started,
    status: passed ? "passed" : "failed",
    ...(stopped ? { stopped: true } : {}),
    ...(mockReport ? { mockvia: mockReport } : {}),
    tests,
  };
  options.events?.emit("runEnd", result);
  return result;
}
