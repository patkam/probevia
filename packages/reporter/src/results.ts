import {
  describeStep,
  displayPath,
  type PreparedRun,
  type RunResult,
  type StepResult,
  type TestResult,
} from "@probevia/core";
import type { Results, StepReport, TestReport } from "@probevia/schema";

type Mask = (text: string) => string;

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
    ...(result.errorAt === undefined
      ? {}
      : {
          errorAt: {
            ...result.errorAt,
            file: displayPath(result.errorAt.file, root),
          },
        }),
    ...(result.session === undefined ? {} : { session: result.session }),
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
    startedAt: run.startedAt.toISOString(),
    durationMs: wholeMs(run.durationMs),
    capture: { screenshots: config.settings.capture.screenshots },
    tests: run.tests.map((test) => toTest(test, config.root, mask)),
  };
}
