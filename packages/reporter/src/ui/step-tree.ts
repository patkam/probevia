import type { StepCall, StepReport } from "@probevia/schema";

export interface StepLeaf {
  kind: "step";
  index: number;
  step: StepReport;
}

export interface StepGroup {
  kind: "group";
  key: string;
  call: StepCall;
  first: number;
  last: number;
  status: StepReport["status"];
  durationMs: number;
  children: StepNode[];
}

export type StepNode = StepLeaf | StepGroup;

function keyOf({ file, line, column }: StepCall): string {
  return `${file}:${line}:${column}`;
}

function statusOf(steps: readonly StepReport[]): StepReport["status"] {
  if (steps.some(({ status }) => status === "failed")) return "failed";
  return steps.every(({ status }) => status === "skipped")
    ? "skipped"
    : "passed";
}

export function buildStepTree(
  steps: readonly StepReport[],
  depth = 0,
  offset = 0,
): StepNode[] {
  const nodes: StepNode[] = [];
  let index = 0;
  while (index < steps.length) {
    const step = steps[index] as StepReport;
    const call = step.calls?.[depth];
    if (!call) {
      nodes.push({ kind: "step", index: offset + index, step });
      index += 1;
      continue;
    }
    const key = keyOf(call);
    const rest = steps.slice(index);
    const end = rest.findIndex(({ calls }) => {
      const other = calls?.[depth];
      return !other || keyOf(other) !== key;
    });
    const inside = end === -1 ? rest : rest.slice(0, end);
    const first = offset + index;
    nodes.push({
      kind: "group",
      key: `${key}@${first}`,
      call,
      first,
      last: first + inside.length - 1,
      status: statusOf(inside),
      durationMs: inside.reduce((sum, { durationMs }) => sum + durationMs, 0),
      children: buildStepTree(inside, depth + 1, first),
    });
    index += inside.length;
  }
  return nodes;
}

export interface StepSection {
  phase: StepReport["phase"];
  first: number;
  nodes: StepNode[];
}

export function buildSections(steps: readonly StepReport[]): StepSection[] {
  const starts = steps.flatMap(({ phase }, index) =>
    index === 0 || phase !== steps[index - 1]?.phase ? [index] : [],
  );
  return starts.map((first, index) => ({
    phase: steps[first]?.phase,
    first,
    nodes: buildStepTree(steps.slice(first, starts[index + 1]), 0, first),
  }));
}
