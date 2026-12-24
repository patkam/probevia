import type { ParamsOf, StepPlace } from "@probevia/protocol";
import type { Step } from "@probevia/schema";
import {
  type DraftStep,
  isCompleteStep,
  phases,
  stepsIn,
} from "./draft-model.js";

export interface StartedStep extends StepPlace {
  id: string;
  step: Step;
}

type StepChange = ParamsOf<"debug.resume">["changes"][number];

const isAt =
  (place: StepPlace) =>
  ({ phase, index }: StepPlace) =>
    phase === place.phase && index === place.index;

export const placedSteps = (steps: readonly DraftStep[]): StartedStep[] =>
  phases.flatMap((phase) =>
    stepsIn(steps, phase).map(({ id, step }, index) => ({
      id,
      phase,
      index,
      step,
    })),
  );

export function stepPlaceAt(
  steps: readonly { phase: StepPlace["phase"]; line?: number }[],
  line: number,
): StepPlace | undefined {
  const wanted = steps.find((step) => step.line === line);
  if (!wanted) return undefined;
  const { phase } = wanted;
  const inPhase = steps.filter((step) => step.phase === phase);
  return { phase, index: inPhase.indexOf(wanted) };
}

function matched(
  started: readonly StartedStep[],
  steps: readonly DraftStep[],
): { was: StartedStep; now: DraftStep | undefined }[] {
  const known = new Set(started.map(({ id }) => id));
  return started.map((was) => ({
    was,
    now:
      steps.find(({ id }) => id === was.id) ??
      steps.find(
        ({ id, phase, from }) =>
          phase === was.phase && from === was.index && !known.has(id),
      ),
  }));
}

export function draftStepAt(
  started: readonly StartedStep[],
  steps: readonly DraftStep[],
  place: StepPlace,
): DraftStep | undefined {
  return matched(started, steps).find(({ was }) => isAt(place)(was))?.now;
}

export function changesSince(
  started: readonly StartedStep[],
  steps: readonly DraftStep[],
  passed: readonly StepPlace[],
): { changes: StepChange[]; isComplete: boolean; needsRestart: boolean } {
  const pairs = matched(started, steps);
  const kept = pairs.flatMap(({ was, now }) =>
    now?.phase === was.phase ? [now] : [],
  );
  const present = new Set(kept);
  const order = steps.filter((item) => present.has(item));
  const changes = pairs
    .filter(({ was }) => !passed.some(isAt(was)))
    .flatMap(({ was: { phase, index, step }, now }) => {
      if (now?.phase !== phase) {
        return [{ phase, index, step: { ...step, enabled: false } }];
      }
      return JSON.stringify(now.step) === JSON.stringify(step)
        ? []
        : [{ phase, index, step: now.step }];
    });
  return {
    changes,
    isComplete: changes.every(({ step }) => isCompleteStep(step)),
    needsRestart:
      steps.length > kept.length || order.some((item, at) => item !== kept[at]),
  };
}
