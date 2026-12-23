import type { Step, StepOf } from "@probevia/schema";
import type { Diagnostic, FilePosition } from "./diagnostics.js";
import { type FlowLibrary, flowsFolder } from "./flows.js";
import type { SecretRegistry } from "./secrets.js";
import type { Path, Source } from "./source.js";
import { didYouMean } from "./suggest.js";
import type { LoadedFlow, StepField } from "./test-loader.js";
import {
  type EnvironmentVariables,
  type Interpolation,
  interpolate,
  toText,
} from "./variables.js";

export interface FlowCall extends FilePosition {
  flow: string;
  name: string;
}

export interface StepOrigin extends FilePosition {
  calls: FlowCall[];
}

export interface ExpandedStep {
  step: Step;
  origin: StepOrigin;
}

export interface ExpandOptions {
  library: FlowLibrary;
  variables: Readonly<Record<string, string>>;
  env: EnvironmentVariables;
  secrets: SecretRegistry;
  runtimeNames: Set<string>;
  field?: StepField;
  literal?: boolean;
  checkStep(step: Step): { path: Path; message: string } | undefined;
}

interface Frame {
  source: Source;
  steps: readonly Step[];
  variables: Readonly<Record<string, string>>;
  calls: FlowCall[];
  field: StepField;
  timeout?: string;
  literal?: boolean;
}

function savedName(step: Step): string | undefined {
  return "shell" in step ? step.shell.saveAs : undefined;
}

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

  const resolve = <Value>(
    { literal, variables, source: from }: Frame,
    value: Value,
    path: Path,
  ): Interpolation<Value> =>
    literal
      ? { value, diagnostics: [] }
      : interpolate(
          value,
          { variables, env, secrets, runtimeNames },
          from,
          path,
        );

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
  ): Record<string, string> => {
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
    const defaults = Object.fromEntries(
      Object.entries(params).flatMap(([name, value]) =>
        value === null || Object.hasOwn(given, name) ? [] : [[name, value]],
      ),
    );
    const scope = { env, secrets, runtimeNames };
    const sent = resolve(frame, toText(given), [...path, "with"]);
    const filled = interpolate(
      toText(defaults),
      { ...scope, variables: options.variables },
      flowSource,
      ["params"],
    );
    report(frame.calls, [
      ...unknown,
      ...missingDiagnostics,
      ...sent.diagnostics,
    ]);
    report(calls, filled.diagnostics);
    const blanks = Object.fromEntries(missing.map((name) => [name, ""]));
    return { ...blanks, ...filled.value, ...sent.value };
  };

  const visitUse = (frame: Frame, step: StepOf<"use">, path: Path) => {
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
    const params = paramsOf(frame, step, path, loaded, calls);
    const timeout = step.timeout ?? frame.timeout;
    visit({
      source: loaded.source,
      steps: loaded.flow.steps,
      field: "steps",
      variables: { ...options.variables, ...params },
      calls,
      ...(timeout === undefined ? {} : { timeout }),
    });
  };

  const visit = (frame: Frame) => {
    for (const [index, step] of frame.steps.entries()) {
      const path = [frame.field, index];
      if ("use" in step) {
        visitUse(frame, step, path);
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
      expanded.push({
        step:
          frame.timeout === undefined
            ? resolved.value
            : { timeout: frame.timeout, ...resolved.value },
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
    variables: options.variables,
    calls: [],
    field: options.field ?? "steps",
    literal: options.literal ?? false,
  });
  return { steps: expanded, diagnostics };
}
