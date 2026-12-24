import {
  isEnabled,
  type PoolReference,
  parsePoolReference,
  type Step,
  type StepOf,
} from "@probevia/schema";
import type { Diagnostic, FilePosition } from "./diagnostics.js";
import { type FlowLibrary, flowsFolder } from "./flows.js";
import { type PoolLibrary, poolProblem } from "./pool-files.js";
import type { SecretRegistry } from "./secrets.js";
import type { Path, Source } from "./source.js";
import { didYouMean } from "./suggest.js";
import type { LoadedFlow, StepField } from "./test-loader.js";
import {
  type EnvironmentVariables,
  type Interpolation,
  interpolate,
  type ReadPool,
  toText,
} from "./variables.js";

export interface FlowCall extends FilePosition {
  flow: string;
  name: string;
}

export interface StepOrigin extends FilePosition {
  calls: FlowCall[];
}

export type SavedValues = Readonly<Record<string, string>>;

export interface RuntimeValues {
  saved: SavedValues;
  readPool(reference: PoolReference): string;
}

export type CompleteStep = (values: RuntimeValues) => Step;

export interface ExpandedStep {
  step: Step;
  origin: StepOrigin;
  complete?: CompleteStep;
  pools?: readonly string[];
  fileStep?: number;
}

export interface ExpandOptions {
  library: FlowLibrary;
  pools: PoolLibrary;
  variables: Readonly<Record<string, string>>;
  env: EnvironmentVariables;
  secrets: SecretRegistry;
  runtimeNames: Set<string>;
  field?: StepField;
  literal?: boolean;
  checkStep(step: Step): { path: Path; message: string } | undefined;
}

type Values = Readonly<Record<string, string>>;

interface FrameScope {
  variables: Values;
  isRuntime(name: string): boolean;
  poolsBehind(name: string): readonly string[];
  valuesAt(values: RuntimeValues): Values;
}

interface Reader extends FrameScope {
  source: Source;
  literal?: boolean;
}

interface Frame extends Reader {
  steps: readonly Step[];
  calls: FlowCall[];
  field: StepField;
  timeout?: string;
  fileStep?: number;
}

export const lastDownloadName = "lastDownload";

export function savedName(step: Step): string | undefined {
  if ("download" in step) return lastDownloadName;
  if ("read" in step) return step.read.saveAs;
  return "shell" in step ? step.shell.saveAs : undefined;
}

const explainMissing = (name: string) =>
  `variable "${name}" ยังไม่มีค่า เพราะ step ที่เก็บค่านี้ไม่ได้ run`;

export function expandSteps(
  source: Source,
  steps: readonly Step[],
  options: ExpandOptions,
): { steps: ExpandedStep[]; diagnostics: Diagnostic[] } {
  const { library, env, secrets, runtimeNames } = options;
  const expanded: ExpandedStep[] = [];
  const diagnostics: Diagnostic[] = [];

  const report = (calls: readonly FlowCall[], found: readonly Diagnostic[]) => {
    const [caller] = calls;
    diagnostics.push(
      ...found.map((diagnostic) =>
        caller
          ? {
              ...diagnostic,
              calledFrom: [
                { file: caller.file, line: caller.line, column: caller.column },
              ],
            }
          : diagnostic,
      ),
    );
  };

  const root: FrameScope = {
    variables: options.variables,
    isRuntime: (name) => runtimeNames.has(name),
    poolsBehind: () => [],
    valuesAt: ({ saved }) => ({ ...options.variables, ...saved }),
  };

  const checkPool: ReadPool = (reference, report) => {
    const problem = poolProblem(options.pools, reference);
    if (problem !== undefined) report(problem);
    return undefined;
  };

  const poolsOf = (
    { poolsBehind }: FrameScope,
    names: readonly string[],
  ): string[] => [
    ...new Set(
      names.flatMap((name) => {
        const reference = parsePoolReference(name);
        return reference ? [reference.pool] : poolsBehind(name);
      }),
    ),
  ];

  const resolve = <Value>(
    { literal, variables, isRuntime, source: from }: Reader,
    value: Value,
    path: Path,
  ): Interpolation<Value> =>
    literal
      ? { value, diagnostics: [], runtimeNames: [] }
      : interpolate(
          value,
          { variables, isRuntime, env, secrets, readPool: checkPool },
          from,
          path,
        );

  const resolveNow = <Value>(
    { source: from, valuesAt }: Reader,
    value: Value,
    path: Path,
    values: RuntimeValues,
  ): Value => {
    const variables = valuesAt(values);
    const { value: resolved, diagnostics: problems } = interpolate(
      value,
      { variables, env, secrets, explainMissing, readPool: values.readPool },
      from,
      path,
    );
    if (problems.length > 0) {
      const messages = problems.map(({ message }) => message);
      throw new Error([...new Set(messages)].join("\n"));
    }
    return resolved;
  };

  const problemWith = (frame: Frame, name: string): string | undefined => {
    const active = frame.calls.map(({ flow }) => flow);
    const start = active.indexOf(name);
    if (start !== -1) {
      const route = [...active.slice(start), name].join(" → ");
      return `reusable steps เรียกวนกลับ: ${route}`;
    }
    if (library.has(name)) return undefined;
    const names = [...library.keys()];
    const listed = names.length > 0 ? names.join(", ") : "ยังไม่มี";
    return `ไม่มี reusable steps "${name}" ใน ${flowsFolder}/${didYouMean(name, names)} ที่มีคือ ${listed}`;
  };

  const paramsOf = (
    frame: Frame,
    { use, with: given = {} }: StepOf<"use">,
    path: Path,
    { source: flowSource, flow }: LoadedFlow,
    calls: readonly FlowCall[],
  ): FrameScope => {
    const params = flow.params ?? {};
    const names = Object.keys(params);
    const unknown = Object.keys(given)
      .filter((name) => !names.includes(name))
      .map((name) =>
        frame.source.atKey(
          [...path, "with", name],
          `reusable steps "${use}" ไม่รับค่า "${name}"${didYouMean(name, names)}`,
        ),
      );
    const missing = names.filter(
      (name) => params[name] === null && !Object.hasOwn(given, name),
    );
    const missingDiagnostics = missing.map((name) =>
      frame.source.at(
        [...path, "use"],
        `reusable steps "${use}" ต้องได้ค่า "${name}" ให้ใส่ใน with`,
      ),
    );
    report(frame.calls, [...unknown, ...missingDiagnostics]);
    const values: Record<string, string> = Object.fromEntries(
      missing.map((name) => [name, ""]),
    );
    const later = new Map<
      string,
      { resolve(values: RuntimeValues): string; pools: string[] }
    >();
    const defaultsReader: Reader = { ...root, source: flowSource };
    const fill = (
      from: Reader,
      callers: readonly FlowCall[],
      name: string,
      value: string,
      valuePath: Path,
    ) => {
      const resolved = resolve(from, value, valuePath);
      report(callers, resolved.diagnostics);
      values[name] = resolved.value;
      if (resolved.runtimeNames.length > 0) {
        later.set(name, {
          resolve: (runtime) => resolveNow(from, value, valuePath, runtime),
          pools: poolsOf(from, resolved.runtimeNames),
        });
      }
    };
    for (const [name, value] of Object.entries(params)) {
      if (value === null || Object.hasOwn(given, name)) continue;
      fill(defaultsReader, calls, name, String(value), ["params", name]);
    }
    for (const [name, value] of Object.entries(toText(given))) {
      fill(frame, frame.calls, name, value, [...path, "with", name]);
    }
    return {
      variables: { ...options.variables, ...values },
      isRuntime: (name) =>
        later.has(name) ||
        (!Object.hasOwn(values, name) && runtimeNames.has(name)),
      poolsBehind: (name) => later.get(name)?.pools ?? [],
      valuesAt: (runtime) => ({
        ...root.valuesAt(runtime),
        ...values,
        ...Object.fromEntries(
          [...later].map(([name, value]) => [name, value.resolve(runtime)]),
        ),
      }),
    };
  };

  const visitUse = (
    frame: Frame,
    step: StepOf<"use">,
    path: Path,
    fileStep: number,
  ) => {
    const problem = problemWith(frame, step.use);
    if (problem !== undefined) {
      report(frame.calls, [frame.source.at([...path, "use"], problem)]);
      return;
    }
    const { loaded, diagnostics: broken = [] } = library.get(step.use) ?? {};
    const call: FlowCall = {
      flow: step.use,
      name: loaded?.flow.name ?? step.use,
      file: frame.source.file,
      ...frame.source.positionOf(path),
    };
    const calls = [...frame.calls, call];
    report(calls, broken);
    if (!loaded) return;
    const scope = paramsOf(frame, step, path, loaded, calls);
    const timeout = step.timeout ?? frame.timeout;
    visit({
      ...scope,
      source: loaded.source,
      steps: loaded.flow.steps,
      field: "steps",
      calls,
      fileStep,
      ...(timeout === undefined ? {} : { timeout }),
    });
  };

  const visit = (frame: Frame) => {
    for (const [index, step] of frame.steps.entries()) {
      if (!isEnabled(step)) continue;
      const path = [frame.field, index];
      const { fileStep = index } = frame;
      if ("use" in step) {
        visitUse(frame, step, path, fileStep);
        continue;
      }
      const resolved = resolve(frame, step, path);
      const problem = options.checkStep(resolved.value);
      report(frame.calls, [
        ...resolved.diagnostics,
        ...(problem
          ? [frame.source.at([...path, ...problem.path], problem.message)]
          : []),
      ]);
      const saved = savedName(step);
      if (saved !== undefined) runtimeNames.add(saved);
      const withTimeout = (value: Step): Step =>
        frame.timeout === undefined
          ? value
          : { timeout: frame.timeout, ...value };
      const pools = poolsOf(frame, resolved.runtimeNames);
      expanded.push({
        step: withTimeout(resolved.value),
        fileStep,
        ...(pools.length > 0 ? { pools } : {}),
        ...(resolved.runtimeNames.length > 0
          ? {
              complete: (values) =>
                withTimeout(resolveNow(frame, step, path, values)),
            }
          : {}),
        origin: {
          file: frame.source.file,
          ...frame.source.positionOf(path),
          calls: frame.calls,
        },
      });
    }
  };

  visit({
    source,
    steps,
    ...root,
    calls: [],
    field: options.field ?? "steps",
    literal: options.literal ?? false,
  });
  return { steps: expanded, diagnostics };
}
