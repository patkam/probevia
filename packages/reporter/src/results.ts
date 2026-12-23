import {
  type AttemptResult,
  describeStep,
  displayPath,
  type FilePosition,
  type PreparedRun,
  type RunResult,
  type StepResult,
  type TestResult,
} from "@probevia/core";
import type {
  AttemptReport,
  Results,
  StepReport,
  TestReport,
} from "@probevia/schema";

type Mask = (text: string) => string;

const longestOutput = 20_000;

function lastPart(text: string): string {
  return text.length > longestOutput ? `…${text.slice(-longestOutput)}` : text;
}

const wholeMs = (value: number) => Math.round(value);

function toCalls(
  { file, calls }: StepResult["position"],
  root: string,
  mask: Mask,
): Pick<StepReport, "file" | "calls"> {
  if (calls.length === 0) return {};
  return {
    file: displayPath(file, root),
    calls: calls.map((call) => ({
      ...call,
      name: mask(call.name),
      file: displayPath(call.file, root),
    })),
  };
}

function toStep(result: StepResult, root: string, mask: Mask): StepReport {
  const { step, position, error, usedFallback, screenshotError } = result;
  return {
    description: mask(describeStep(step)),
    ...(result.phase === undefined ? {} : { phase: result.phase }),
    ...toCalls(position, root, mask),
    line: position.line,
    column: position.column,
    status: result.status,
    durationMs: wholeMs(result.durationMs),
    ...(result.videoTimeMs === undefined
      ? {}
      : { videoTimeMs: wholeMs(result.videoTimeMs) }),
    ...(result.storage === undefined ? {} : { storage: result.storage }),
    ...(result.reusedSession ? { reusedSession: true } : {}),
    ...(error === undefined ? {} : { error: mask(error) }),
    ...(usedFallback === undefined ? {} : { usedFallback: mask(usedFallback) }),
    screenshots: result.screenshots.map(({ name, path, automatic }) => ({
      name: mask(name),
      path,
      automatic,
    })),
    ...(screenshotError === undefined
      ? {}
      : { screenshotError: mask(screenshotError) }),
    ...(result.downloads === undefined
      ? {}
      : {
          downloads: result.downloads.map((file) => ({
            ...file,
            name: mask(file.name),
          })),
        }),
    ...(result.output === undefined
      ? {}
      : {
          output: {
            ...result.output,
            stdout: lastPart(mask(result.output.stdout)),
            stderr: lastPart(mask(result.output.stderr)),
          },
        }),
  };
}

function toErrorAt(
  errorAt: FilePosition | undefined,
  root: string,
): Pick<TestReport, "errorAt"> {
  return errorAt === undefined
    ? {}
    : { errorAt: { ...errorAt, file: displayPath(errorAt.file, root) } };
}

function toAttempt(
  { status, startedAt, durationMs, error, errorAt }: AttemptResult,
  root: string,
  mask: Mask,
): AttemptReport {
  return {
    status,
    startedAt: startedAt.toISOString(),
    durationMs: wholeMs(durationMs),
    ...(error === undefined ? {} : { error: mask(error) }),
    ...toErrorAt(errorAt, root),
  };
}

function toTest(result: TestResult, root: string, mask: Mask): TestReport {
  return {
    file: displayPath(result.file, root),
    name: mask(result.name),
    tags: result.tags.map(mask),
    browser: result.browser,
    status: result.status,
    startedAt: result.startedAt.toISOString(),
    durationMs: wholeMs(result.durationMs),
    ...(result.error === undefined ? {} : { error: mask(result.error) }),
    ...toErrorAt(result.errorAt, root),
    ...(result.flaky ? { flaky: true } : {}),
    ...(result.stopped ? { stopped: true } : {}),
    ...(result.attempts === undefined
      ? {}
      : {
          attempts: result.attempts.map((item) => toAttempt(item, root, mask)),
        }),
    ...(result.session === undefined ? {} : { session: result.session }),
    ...(result.video === undefined ? {} : { video: { path: result.video } }),
    ...(result.videoError === undefined
      ? {}
      : { videoError: mask(result.videoError) }),
    ...(result.network === undefined ? {} : { network: result.network }),
    ...(result.networkError === undefined
      ? {}
      : { networkError: mask(result.networkError) }),
    steps: result.steps.map((step) => toStep(step, root, mask)),
  };
}

export function toResults(prepared: PreparedRun, run: RunResult): Results {
  const { config, secrets } = prepared.project;
  const mask: Mask = (text) => secrets.mask(text);
  return {
    version: 1,
    id: run.id,
    ...(config.name === undefined ? {} : { project: mask(config.name) }),
    ...(config.envName === undefined ? {} : { environment: config.envName }),
    status: run.status,
    ...(run.stopped ? { stopped: true } : {}),
    startedAt: run.startedAt.toISOString(),
    durationMs: wholeMs(run.durationMs),
    capture: {
      screenshots: config.settings.capture.screenshots,
      video: config.settings.capture.video,
      network: config.settings.network,
      storage: config.settings.storage,
    },
    tests: run.tests.map((test) => toTest(test, config.root, mask)),
  };
}
