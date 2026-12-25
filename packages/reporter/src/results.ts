import { basename, isAbsolute } from "node:path";
import {
  type AttemptResult,
  describeStep,
  displayPath,
  type FilePosition,
  hideIfSecret,
  type PreparedRun,
  type RunResult,
  type StepResult,
  type TestResult,
} from "@probevia/core";
import type {
  AttemptReport,
  MockUse,
  Results,
  Step,
  StepProblem,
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

const longestValue = 500;

function toProblem({ kind, ...values }: StepProblem, mask: Mask): StepProblem {
  const shown = Object.entries(values).map(([name, value]) => {
    const text = mask(value);
    return [
      name,
      text.length > longestValue ? `${text.slice(0, longestValue)}…` : text,
    ];
  });
  return { kind, ...Object.fromEntries(shown) };
}

function toShownStep(
  step: Step,
  root: string,
  mask: Mask,
): Record<string, unknown> {
  const change = (item: unknown, say: Mask): unknown => {
    if (typeof item === "string") return say(item);
    if (Array.isArray(item)) return item.map((inner) => change(inner, say));
    if (item === null || typeof item !== "object") return item;
    return Object.fromEntries(
      Object.entries(item).map(([key, inner]) => [key, change(inner, say)]),
    );
  };
  const plain: Mask = (text) =>
    mask(isAbsolute(text) ? displayPath(text, root) : text);
  const shown = change(step, plain) as Record<string, unknown>;
  if (!("storage" in step) || !("key" in step.storage)) return shown;
  const { key } = step.storage;
  const hide: Mask = (text) => hideIfSecret(key, text);
  const storage = Object.entries(shown.storage as object).map(
    ([name, value]) => [
      name,
      ["value", "expect"].includes(name) ? change(value, hide) : value,
    ],
  );
  return { ...shown, storage: Object.fromEntries(storage) };
}

function toStep(result: StepResult, root: string, mask: Mask): StepReport {
  const { step, position, error, problem, usedFallback, screenshotError } =
    result;
  return {
    description: mask(describeStep(step)),
    step: toShownStep(step, root, mask),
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
    ...(problem === undefined ? {} : { problem: toProblem(problem, mask) }),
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
    ...(result.saved === undefined
      ? {}
      : { saved: { ...result.saved, value: mask(result.saved.value) } }),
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

function toMockUse(
  { applied, requests }: MockUse,
  mask: Mask,
): Pick<TestReport, "mockvia"> {
  return {
    mockvia: {
      applied,
      requests: requests.map(({ durationMs, ...request }) => ({
        ...request,
        url: mask(request.url),
        ...(durationMs === undefined
          ? {}
          : { durationMs: wholeMs(durationMs) }),
      })),
    },
  };
}

function toTest(result: TestResult, root: string, mask: Mask): TestReport {
  return {
    file: displayPath(result.file, root),
    name: mask(result.name),
    tags: result.tags.map(mask),
    browser: result.browser,
    ...(result.browserVersion === undefined
      ? {}
      : { browserVersion: result.browserVersion }),
    ...(result.row === undefined
      ? {}
      : {
          row: {
            ...result.row,
            label: mask(result.row.label),
            file: displayPath(result.row.file, root),
          },
        }),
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
    ...(result.pools === undefined
      ? {}
      : {
          pools: result.pools.map(({ values, ...use }) => ({
            ...use,
            values: Object.fromEntries(
              Object.entries(values).map(([name, value]) => [
                name,
                mask(value),
              ]),
            ),
          })),
        }),
    ...(result.video === undefined ? {} : { video: { path: result.video } }),
    ...(result.videoError === undefined
      ? {}
      : { videoError: mask(result.videoError) }),
    ...(result.network === undefined ? {} : { network: result.network }),
    ...(result.networkError === undefined
      ? {}
      : { networkError: mask(result.networkError) }),
    ...(result.mockvia === undefined ? {} : toMockUse(result.mockvia, mask)),
    steps: result.steps.map((step) => toStep(step, root, mask)),
  };
}

export function toResults(prepared: PreparedRun, run: RunResult): Results {
  const { config, secrets } = prepared.project;
  const mask: Mask = (text) => secrets.mask(text);
  return {
    version: 2,
    id: run.id,
    folder: basename(run.dir),
    ...(run.source === undefined ? {} : { source: run.source }),
    ...(run.git === undefined
      ? {}
      : {
          git: {
            commit: run.git.commit,
            ...(run.git.branch === undefined
              ? {}
              : { branch: mask(run.git.branch) }),
          },
        }),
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
    ...(run.mockvia === undefined ? {} : { mockvia: run.mockvia }),
    tests: run.tests.map((test) => toTest(test, config.root, mask)),
  };
}
