import type { ExpandedStep, FlowCall } from "./expand.js";
import type { FlowLibrary } from "./flows.js";

export interface KeptSession {
  flow: string;
  key: string;
  stepCount: number;
  checksFrom: number;
}

export type KeepSessionSetting = false | readonly string[];

export function findKeptSession(
  steps: readonly ExpandedStep[],
  library: FlowLibrary,
  setting: KeepSessionSetting,
  baseUrl: string | undefined,
): KeptSession | undefined {
  if (setting === false) return undefined;
  const isKept = ({ flow }: FlowCall) =>
    library.get(flow)?.loaded?.flow.keepSession ?? setting.includes(flow);
  const call = steps[0]?.origin.calls.find(isKept);
  if (!call) return undefined;
  const end = steps.findIndex(({ origin }) => !origin.calls.includes(call));
  const inside = (end === -1 ? steps : steps.slice(0, end)).map(
    ({ step }) => step,
  );
  const lastAction = inside.findLastIndex((step) => !("expect" in step));
  return {
    flow: call.flow,
    key: JSON.stringify([baseUrl, inside]),
    stepCount: inside.length,
    checksFrom: lastAction + 1,
  };
}
