import type { FlowSummary } from "@probevia/protocol";
import { isEnabled, type Step, type StepOf } from "@probevia/schema";
import type { Draft, DraftStep } from "../../app/draft-model.js";
import { useProjectQuery } from "../../app/engine.js";

export interface UseProblem {
  kind: "notFound" | "missing" | "unknown";
  names: readonly string[];
}

export function callProblemOf(
  step: StepOf<"use">,
  flows: readonly FlowSummary[],
): UseProblem | undefined {
  const flow = flows.find((candidate) => candidate.flow === step.use);
  if (!flow) return { kind: "notFound", names: [step.use] };
  if (!flow.readable) return undefined;
  const given = step.with ?? {};
  const missing = Object.keys(flow.params).filter(
    (name) => flow.params[name] === null && !Object.hasOwn(given, name),
  );
  if (missing.length > 0) return { kind: "missing", names: missing };
  const unknown = Object.keys(given).filter(
    (name) => !Object.hasOwn(flow.params, name),
  );
  return unknown.length > 0 ? { kind: "unknown", names: unknown } : undefined;
}

export function useCallProblems(
  path: string,
  { steps }: Pick<Draft, "steps">,
): ReadonlyMap<DraftStep, UseProblem> {
  const { data: flows } = useProjectQuery("flows.list", { path });
  if (!flows) return new Map();
  return new Map(
    steps.flatMap((item) => {
      const { step } = item;
      if (!("use" in step) || !isEnabled(step) || step.use === "") {
        return [];
      }
      const problem = callProblemOf(step, flows);
      return problem ? [[item, problem] as const] : [];
    }),
  );
}

const flowsUsedIn = (steps: readonly Step[]) =>
  steps.flatMap((step) => ("use" in step ? [step.use] : []));

function reaches(
  flows: readonly FlowSummary[],
  from: string,
  wanted: string,
  seen: Set<string> = new Set(),
): boolean {
  if (from === wanted) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  const flow = flows.find((candidate) => candidate.flow === from);
  return flowsUsedIn(flow?.steps ?? []).some((next) =>
    reaches(flows, next, wanted, seen),
  );
}

export function usableFlows(
  flows: readonly FlowSummary[],
  file: string,
): FlowSummary[] {
  const own = flows.find((flow) => flow.file === file)?.flow;
  return flows.filter(
    ({ flow }) => own === undefined || !reaches(flows, flow, own),
  );
}
