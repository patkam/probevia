import type {
  FlowParams,
  PlannedStep,
  SavedSteps,
  StepPhase,
} from "@probevia/protocol";
import {
  type Scalar,
  type Step,
  stepSchema,
  variableNameSchema,
} from "@probevia/schema";
import {
  lastDownload,
  savedBy,
  variablesIn,
} from "../features/editor/used-variables.js";

export const phases: readonly StepPhase[] = [
  "beforeEach",
  "steps",
  "afterEach",
];

export interface DraftStep {
  id: string;
  phase: StepPhase;
  step: Step;
  from?: number;
}

export interface FlowDetails {
  name: string;
  params: FlowParams;
  found: readonly string[];
}

export interface Content {
  steps: DraftStep[];
  selected?: string;
  isPreselected?: true;
  flow?: FlowDetails;
}

export interface Draft extends Content {
  version: string;
  original: string;
  past: readonly Content[];
  future: readonly Content[];
  typing?: string;
  savedTexts: Readonly<Record<string, string>>;
}

export interface OpenedSteps {
  file: string;
  name: string;
  version: string;
  text: string;
  steps: readonly (PlannedStep & { line?: number })[];
  params?: FlowParams;
}

const longestHistory = 100;

export const newFlowFile = "flows/";

export const isFlowFile = (file: string) => file.startsWith(newFlowFile);

function keyOfContent({
  steps,
  flow,
}: {
  steps: readonly PlannedStep[];
  flow?: Pick<FlowDetails, "name" | "params">;
}): string {
  const written = steps.map(({ phase, step }) => [phase, step]);
  const params = Object.entries(flow?.params ?? {}).sort(([left], [right]) =>
    left < right ? -1 : 1,
  );
  return JSON.stringify([written, flow?.name.trim(), params]);
}

export const stepsIn = (steps: readonly DraftStep[], phase: StepPhase) =>
  steps.filter((item) => item.phase === phase);

const inOrder = (steps: readonly DraftStep[]) =>
  phases.flatMap((phase) => stepsIn(steps, phase));

export const isUnsaved = (draft: Draft) =>
  keyOfContent(draft) !== draft.original;

export const earlierText = (draft: Draft) =>
  draft.savedTexts[keyOfContent(draft)];

export function draftFrom(opened: OpenedSteps): Draft {
  const { version, steps, params, name, text } = opened;
  const numbered = phases.flatMap((phase) =>
    steps
      .filter((item) => item.phase === phase)
      .map(({ step }, from) => ({ id: `${phase}:${from}`, phase, step, from })),
  );
  const first = numbered.find(({ phase }) => phase === "steps");
  const flow = params ? { name, params, found: [] } : undefined;
  const original = keyOfContent({ steps: numbered, ...(flow ? { flow } : {}) });
  return {
    version,
    original,
    steps: numbered,
    past: [],
    future: [],
    savedTexts: { [original]: text },
    ...(flow ? { flow } : {}),
    ...(first ? { selected: first.id, isPreselected: true } : {}),
  };
}

function withPicked(draft: Draft, selected: string): Draft {
  const { isPreselected: _isPreselected, ...others } = draft;
  return { ...others, selected };
}

export function currentDraft(
  stored: Draft | undefined,
  opened: OpenedSteps,
): Draft {
  if (!stored) return draftFrom(opened);
  if (stored.version === opened.version) return stored;
  const fresh = draftFrom(opened);
  if (fresh.original === stored.original) {
    const { version, savedTexts } = fresh;
    return { ...stored, version, savedTexts };
  }
  if (isUnsaved(stored)) return stored;
  const picked = stored.isPreselected ? undefined : stored.selected;
  const kept = fresh.steps.some(({ id }) => id === picked);
  return kept && picked !== undefined ? withPicked(fresh, picked) : fresh;
}

export function withLineSelected(
  draft: Draft,
  { steps }: OpenedSteps,
  line: number,
): Draft {
  const wanted = steps.find((step) => step.line === line);
  if (!wanted) return draft;
  const { phase } = wanted;
  const from = steps.filter((step) => step.phase === phase).indexOf(wanted);
  const step = draft.steps.find(
    (item) => item.phase === phase && item.from === from,
  );
  return step ? withPicked(draft, step.id) : draft;
}

let added = 0;

function addedStep(phase: StepPhase, step: Step): DraftStep {
  added += 1;
  return { id: `added:${added}`, phase, step };
}

export function placeForNewSteps(draft: Draft): {
  at: number;
  phase: StepPhase;
  after?: DraftStep;
} {
  const { steps, selected, isPreselected } = draft;
  const picked = isPreselected
    ? -1
    : steps.findIndex(({ id }) => id === selected);
  const after = steps[picked];
  if (after) return { at: picked + 1, phase: after.phase, after };
  const at = steps.filter(({ phase }) => phase !== "afterEach").length;
  return { at, phase: "steps" };
}

export function withSteps(draft: Draft, newSteps: readonly Step[]): Draft {
  const { at, phase } = placeForNewSteps(draft);
  const items = newSteps.map((step) => addedStep(phase, step));
  const last = items.at(-1);
  if (!last) return draft;
  const steps = draft.steps.toSpliced(at, 0, ...items);
  return withPicked({ ...draft, steps }, last.id);
}

export function withStepBefore(draft: Draft, id: string, step: Step): Draft {
  const at = draft.steps.findIndex((item) => item.id === id);
  const next = draft.steps[at];
  if (!next) return draft;
  const item = addedStep(next.phase, step);
  const steps = draft.steps.toSpliced(at, 0, item);
  return withPicked({ ...draft, steps }, item.id);
}

export function withStepsAtEnd(draft: Draft, newSteps: readonly Step[]): Draft {
  const { selected: _selected, ...others } = draft;
  return withSteps(others, newSteps);
}

export function withStep(draft: Draft, id: string, step: Step): Draft {
  return {
    ...draft,
    steps: draft.steps.map((item) =>
      item.id === id ? { ...item, step } : item,
    ),
  };
}

export function withoutStep(draft: Draft, id: string): Draft {
  const at = draft.steps.findIndex((item) => item.id === id);
  const steps = draft.steps.filter((item) => item.id !== id);
  if (draft.selected !== id) return { ...draft, steps };
  const { selected: _selected, ...others } = draft;
  const next = steps[Math.min(at, steps.length - 1)];
  return { ...others, steps, ...(next ? { selected: next.id } : {}) };
}

export function withMovedStep(draft: Draft, id: string, to: number): Draft {
  const item = draft.steps.find((step) => step.id === id);
  if (!item) return draft;
  const others = stepsIn(draft.steps, item.phase).filter((it) => it !== item);
  const moved = others.toSpliced(to, 0, item);
  return {
    ...draft,
    steps: inOrder([
      ...draft.steps.filter(({ phase }) => phase !== item.phase),
      ...moved,
    ]),
  };
}

export function withPhase(draft: Draft, id: string, phase: StepPhase): Draft {
  const item = draft.steps.find((step) => step.id === id);
  if (!item || item.phase === phase) return draft;
  const others = draft.steps.filter((step) => step !== item);
  const moved = { id, phase, step: item.step };
  return { ...draft, steps: inOrder([...others, moved]) };
}

export function editedSteps({ steps }: Draft, fromFile: boolean) {
  const edited = (phase: StepPhase) =>
    stepsIn(steps, phase).map(({ step, from }) => ({
      step,
      ...(from === undefined || !fromFile ? {} : { from }),
    }));
  return {
    beforeEach: edited("beforeEach"),
    steps: edited("steps"),
    afterEach: edited("afterEach"),
  };
}

export function savedDraft(
  draft: Draft,
  sent: Draft,
  { version, text }: SavedSteps,
): Draft {
  const places = new Map(
    phases.flatMap((phase) =>
      stepsIn(sent.steps, phase).map(({ id }, from) => [id, { phase, from }]),
    ),
  );
  const placed = <Kept extends Content>(content: Kept): Kept => ({
    ...content,
    steps: content.steps.map(({ from: _from, ...item }) => {
      const place = places.get(item.id);
      return place?.phase === item.phase ? { ...item, from: place.from } : item;
    }),
    ...(content.flow ? { flow: { ...content.flow, found: [] } } : {}),
  });
  const { typing: _typing, ...current } = placed(draft);
  const original = keyOfContent(sent);
  return {
    ...current,
    version,
    original,
    past: draft.past.map(placed),
    future: draft.future.map(placed),
    savedTexts: { ...draft.savedTexts, [original]: text },
  };
}

function contentOf(draft: Draft): Content {
  const { steps, selected, isPreselected, flow } = draft;
  return {
    steps,
    ...(selected === undefined ? {} : { selected }),
    ...(isPreselected ? { isPreselected } : {}),
    ...(flow ? { flow } : {}),
  };
}

function withContent(draft: Draft, content: Content): Draft {
  const { version, original, past, future, savedTexts } = draft;
  return { version, original, past, future, savedTexts, ...content };
}

export function remembered(former: Draft, next: Draft, typing?: string): Draft {
  if (keyOfContent(former) === keyOfContent(next)) return next;
  const { typing: _typing, ...changed } = next;
  if (typing !== undefined && former.typing === typing) {
    return { ...changed, typing, future: [] };
  }
  return {
    ...changed,
    past: [...former.past, contentOf(former)].slice(-longestHistory),
    future: [],
    ...(typing === undefined ? {} : { typing }),
  };
}

export function undone(draft: Draft): Draft {
  const content = draft.past.at(-1);
  if (!content) return draft;
  return {
    ...withContent(draft, content),
    past: draft.past.slice(0, -1),
    future: [contentOf(draft), ...draft.future],
  };
}

export function redone(draft: Draft): Draft {
  const [content, ...future] = draft.future;
  if (!content) return draft;
  return {
    ...withContent(draft, content),
    past: [...draft.past, contentOf(draft)],
    future,
  };
}

export function withSelected(draft: Draft, selected: string): Draft {
  const { typing: _typing, ...others } = draft;
  return withPicked(others, selected);
}

function textsIn(value: unknown, path = ""): [string, string][] {
  if (Array.isArray(value)) return [[path, value.join("\n")]];
  if (value === null || typeof value !== "object") return [[path, `${value}`]];
  return Object.entries(value).flatMap(([name, item]) =>
    textsIn(item, `${path}.${name}`),
  );
}

const longestKeystroke = 2;

function isKeystroke(former: string, next: string): boolean {
  let start = 0;
  while (start < former.length && former[start] === next[start]) start += 1;
  let end = 0;
  const shortest = Math.min(former.length, next.length) - start;
  while (end < shortest && former.at(-1 - end) === next.at(-1 - end)) end += 1;
  const removed = former.length - start - end;
  const added = next.length - start - end;
  return removed + added <= longestKeystroke;
}

export function typedField(former: object, next: object): string | undefined {
  const before = new Map(textsIn(former));
  const after = new Map(textsIn(next));
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (path) => before.get(path) !== after.get(path),
  );
  const [path] = changed;
  if (path === undefined || changed.length > 1) return undefined;
  return isKeystroke(before.get(path) ?? "", after.get(path) ?? "")
    ? path
    : undefined;
}

export function sentVariables(steps: readonly PlannedStep[]): string[] {
  const saved = new Set([
    lastDownload,
    ...steps.flatMap(({ step }) => savedBy(step)),
  ]);
  const used = steps.flatMap(({ step }) => variablesIn(step));
  return [...new Set(used)].filter(
    (name) => variableNameSchema.safeParse(name).success && !saved.has(name),
  );
}

export function withFoundParams(
  former: Draft,
  next: Draft,
  isKnown: (name: string) => boolean,
): Draft {
  const { flow } = next;
  if (!flow || next.steps === former.steps) return next;
  const before = sentVariables(former.steps);
  const used = sentVariables(next.steps);
  const gone = flow.found.filter((name) => !used.includes(name));
  const added = used.filter(
    (name) =>
      !before.includes(name) &&
      !Object.hasOwn(flow.params, name) &&
      !isKnown(name),
  );
  if (gone.length + added.length === 0) return next;
  const kept = Object.entries(flow.params).filter(
    ([name]) => !gone.includes(name),
  );
  return {
    ...next,
    flow: {
      ...flow,
      params: Object.fromEntries([
        ...kept,
        ...added.map((name) => [name, null] as const),
      ]),
      found: [...flow.found.filter((name) => !gone.includes(name)), ...added],
    },
  };
}

export function withFlowName(draft: Draft, name: string): Draft {
  return draft.flow ? { ...draft, flow: { ...draft.flow, name } } : draft;
}

export function withParam(
  draft: Draft,
  name: string,
  value: Scalar | null | undefined,
): Draft {
  if (!draft.flow) return draft;
  const { flow } = draft;
  const { [name]: _former, ...others } = flow.params;
  const params =
    value === undefined ? others : { ...flow.params, [name]: value };
  const found =
    value === null ? flow.found : flow.found.filter((item) => item !== name);
  return { ...draft, flow: { ...flow, params, found } };
}

export const isCompleteStep = (step: Step) =>
  stepSchema.safeParse(step).success;
