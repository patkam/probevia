import {
  isEnabled,
  type PoolReference,
  parsePoolReference,
  type Step,
} from "@probevia/schema";
import type { FlowLibrary } from "./flows.js";
import { placeholdersIn } from "./variables.js";

const poolInCode =
  /\bpool\s*(?:\??\.\s*([\p{L}_$][\p{L}\p{M}\p{N}_$]*)|(?:\?\.)?\s*\[\s*["'`]([^"'`]+)["'`]\s*\])/gu;
const flowInCode = /\buse\s*(?:\(|:)\s*["'`]([^"'`]+)["'`]/g;

function referencesIn(value: unknown): PoolReference[] {
  return placeholdersIn(JSON.stringify(value) ?? "").flatMap(
    (name) => parsePoolReference(name) ?? [],
  );
}

export function poolsOfFlow(
  library: FlowLibrary,
  name: string,
  visited = new Set<string>(),
): string[] {
  const flow = library.get(name)?.loaded?.flow;
  if (!flow || visited.has(name)) return [];
  visited.add(name);
  const steps: readonly Step[] = flow.steps.filter(isEnabled);
  return [
    ...referencesIn([steps, flow.params]).map(({ pool }) => pool),
    ...steps.flatMap((step) =>
      "use" in step ? poolsOfFlow(library, step.use, visited) : [],
    ),
  ];
}

export function poolsInCode(
  code: string,
  library: FlowLibrary,
  known: ReadonlySet<string>,
): string[] {
  const named = [...code.matchAll(poolInCode)].flatMap(
    ([, dotted, quoted]) => dotted ?? quoted ?? [],
  );
  const flows = [...code.matchAll(flowInCode)].flatMap(([, flow = ""]) =>
    poolsOfFlow(library, flow),
  );
  return [...new Set([...named, ...flows])].filter((name) => known.has(name));
}
