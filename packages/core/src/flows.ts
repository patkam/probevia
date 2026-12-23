import { readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { Step } from "@probevia/schema";
import glob from "fast-glob";
import {
  type Diagnostic,
  type FilePosition,
  ProbeviaError,
} from "./diagnostics.js";
import { discoverTests, isTypeScriptTest } from "./discover.js";
import type { Source } from "./source.js";
import {
  type LoadedFlow,
  parseFlow,
  parseTest,
  type StepField,
  stepFields,
} from "./test-loader.js";
import { TypeScriptFile } from "./typescript-source.js";

export const flowsFolder = "flows";

export const flowSuffix = ".flow.yaml";

export function flowNameOf(root: string, file: string): string {
  return relative(join(root, flowsFolder), file)
    .slice(0, -flowSuffix.length)
    .split(sep)
    .join("/");
}

export interface FlowEntry {
  file: string;
  loaded?: LoadedFlow;
  diagnostics: Diagnostic[];
}

export type FlowLibrary = ReadonlyMap<string, FlowEntry>;

export interface FlowUsage {
  flow: string;
  name?: string;
  file: string;
  tests: string[];
  calledFrom: FilePosition[];
}

export interface FlowUsageReport {
  flows: FlowUsage[];
  unreadable: Diagnostic[];
}

interface UseStep {
  flow: string;
  position: FilePosition;
}

async function diagnosticsOr<Value>(
  action: () => Promise<Value>,
): Promise<{ value?: Value; diagnostics: Diagnostic[] }> {
  try {
    return { value: await action(), diagnostics: [] };
  } catch (error) {
    if (error instanceof ProbeviaError) {
      return { diagnostics: error.diagnostics };
    }
    throw error;
  }
}

export async function loadFlows(root: string): Promise<FlowLibrary> {
  const folder = join(root, flowsFolder);
  const files = await glob(`**/*${flowSuffix}`, { cwd: folder });
  const entries = files.sort().map(async (path) => {
    const file = join(folder, path);
    const { value: loaded, diagnostics } = await diagnosticsOr(async () =>
      parseFlow(file, await readFile(file, "utf8")),
    );
    const entry: FlowEntry = {
      file,
      diagnostics,
      ...(loaded ? { loaded } : {}),
    };
    return [path.slice(0, -flowSuffix.length), entry] as const;
  });
  return new Map(await Promise.all(entries));
}

function useSteps(
  source: Source,
  steps: readonly Step[],
  field: StepField = "steps",
): UseStep[] {
  return steps.flatMap((step, index) =>
    "use" in step
      ? [
          {
            flow: step.use,
            position: {
              file: source.file,
              ...source.positionOf([field, index]),
            },
          },
        ]
      : [],
  );
}

async function usesInTest(file: string): Promise<UseStep[]> {
  const text = await readFile(file, "utf8");
  if (isTypeScriptTest(file)) {
    return new TypeScriptFile(file, text).usesOfFlows();
  }
  const { source, test } = parseTest(file, text);
  return stepFields.flatMap((field) =>
    useSteps(source, test[field] ?? [], field),
  );
}

function reachableFrom(
  start: readonly UseStep[],
  usesOf: ReadonlyMap<string, UseStep[]>,
): Set<string> {
  const reached = new Set<string>();
  const visit = (uses: readonly UseStep[]) => {
    for (const { flow } of uses) {
      if (reached.has(flow)) continue;
      reached.add(flow);
      visit(usesOf.get(flow) ?? []);
    }
  };
  visit(start);
  return reached;
}

export async function findFlowUsage(root: string): Promise<FlowUsageReport> {
  const library = await loadFlows(root);
  const files = await discoverTests(root, root, ".");
  const tests = await Promise.all(
    files.map(async (file) => ({
      file,
      ...(await diagnosticsOr(() => usesInTest(file))),
    })),
  );
  const usesOfFlow = new Map(
    [...library].map(([flow, { loaded }]) => [
      flow,
      loaded ? useSteps(loaded.source, loaded.flow.steps) : [],
    ]),
  );
  const usesOfTest = tests.map(({ file, value: uses = [] }) => ({
    file,
    uses,
    reached: reachableFrom(uses, usesOfFlow),
  }));
  const allUses = [
    ...usesOfTest.flatMap(({ uses }) => uses),
    ...[...usesOfFlow.values()].flat(),
  ];
  return {
    flows: [...library].map(([flow, { file, loaded }]) => ({
      flow,
      ...(loaded ? { name: loaded.flow.name } : {}),
      file,
      tests: usesOfTest
        .filter(({ reached }) => reached.has(flow))
        .map((test) => test.file),
      calledFrom: allUses
        .filter((use) => use.flow === flow)
        .map(({ position }) => position),
    })),
    unreadable: [...library.values(), ...tests].flatMap(
      ({ diagnostics }) => diagnostics,
    ),
  };
}
