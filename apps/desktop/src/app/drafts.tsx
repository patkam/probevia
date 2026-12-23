import type { OpenedTest, PlannedStep, StepPhase } from "@probevia/protocol";
import { type Step, stepSchema } from "@probevia/schema";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useCall,
  useProjectQuery,
  useProjectQueryOptions,
  useRefreshProject,
} from "./engine.js";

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

export interface Draft {
  version: string;
  original: string;
  steps: DraftStep[];
  selected?: string;
}

type OpenedYaml = Extract<OpenedTest, { written: "yaml" }>;

const textOfSteps = (steps: readonly PlannedStep[]) =>
  JSON.stringify(steps.map(({ phase, step }) => [phase, step]));

export const stepsIn = (steps: readonly DraftStep[], phase: StepPhase) =>
  steps.filter((item) => item.phase === phase);

const inOrder = (steps: readonly DraftStep[]) =>
  phases.flatMap((phase) => stepsIn(steps, phase));

const isUnsaved = ({ original, steps }: Draft) =>
  textOfSteps(steps) !== original;

export function draftFrom({ version, steps }: OpenedYaml): Draft {
  const numbered = phases.flatMap((phase) =>
    steps
      .filter((item) => item.phase === phase)
      .map(({ step }, from) => ({ id: `${phase}:${from}`, phase, step, from })),
  );
  const first = numbered.find(({ phase }) => phase === "steps");
  return {
    version,
    original: textOfSteps(numbered),
    steps: numbered,
    ...(first ? { selected: first.id } : {}),
  };
}

export function currentDraft(
  stored: Draft | undefined,
  opened: OpenedYaml,
): Draft {
  if (!stored) return draftFrom(opened);
  if (stored.version === opened.version || isUnsaved(stored)) return stored;
  const fresh = draftFrom(opened);
  const kept = fresh.steps.some(({ id }) => id === stored.selected);
  return kept && stored.selected !== undefined
    ? { ...fresh, selected: stored.selected }
    : fresh;
}

export function withLineSelected(
  draft: Draft,
  { steps }: OpenedYaml,
  line: number,
): Draft {
  const wanted = steps.find((step) => step.line === line);
  if (!wanted) return draft;
  const { phase } = wanted;
  const from = steps.filter((step) => step.phase === phase).indexOf(wanted);
  const step = draft.steps.find(
    (item) => item.phase === phase && item.from === from,
  );
  return step ? { ...draft, selected: step.id } : draft;
}

let added = 0;

export function withSteps(draft: Draft, newSteps: readonly Step[]): Draft {
  const at = draft.steps.findIndex(({ id }) => id === draft.selected);
  const phase = draft.steps[at]?.phase ?? "steps";
  const items = newSteps.map((step): DraftStep => {
    added += 1;
    return { id: `added:${added}`, phase, step };
  });
  const last = items.at(-1);
  if (!last) return draft;
  const steps =
    at === -1
      ? inOrder([...draft.steps, ...items])
      : draft.steps.toSpliced(at + 1, 0, ...items);
  return { ...draft, steps, selected: last.id };
}

export function withStepsAtEnd(draft: Draft, newSteps: readonly Step[]): Draft {
  const { selected: _selected, ...others } = draft;
  const last = stepsIn(draft.steps, "steps").at(-1);
  return withSteps(last ? { ...others, selected: last.id } : others, newSteps);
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

function editedSteps({ steps }: Draft, fromFile: boolean) {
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

function savedDraft(draft: Draft, sent: Draft, version: string): Draft {
  const places = new Map(
    phases.flatMap((phase) =>
      stepsIn(sent.steps, phase).map(({ id }, from) => [id, { phase, from }]),
    ),
  );
  return {
    ...draft,
    version,
    original: textOfSteps(sent.steps),
    steps: draft.steps.map(({ from: _from, ...item }) => {
      const place = places.get(item.id);
      return place?.phase === item.phase ? { ...item, from: place.from } : item;
    }),
  };
}

type Drafts = Readonly<Record<string, Draft>>;

interface DraftStore {
  drafts: Drafts;
  read(key: string): Draft | undefined;
  write(key: string, draft: Draft | undefined): void;
}

const DraftsContext = createContext<DraftStore | undefined>(undefined);

export function DraftsProvider({ children }: { children: ReactNode }) {
  const [drafts, setDrafts] = useState<Drafts>({});
  const latest = useRef(drafts);
  const write = useCallback((key: string, draft: Draft | undefined) => {
    const { [key]: _former, ...others } = latest.current;
    latest.current = draft ? { ...others, [key]: draft } : others;
    setDrafts(latest.current);
  }, []);
  const store = useMemo(
    () => ({ drafts, read: (key: string) => latest.current[key], write }),
    [drafts, write],
  );
  return <DraftsContext value={store}>{children}</DraftsContext>;
}

function useDraftStore(): DraftStore {
  const store = useContext(DraftsContext);
  if (!store) throw new Error("no drafts");
  return store;
}

const keyOf = (path: string, file: string) => `${path}\n${file}`;

export function useUnsavedTests(path: string): (file: string) => boolean {
  const { drafts } = useDraftStore();
  return (file) => {
    const draft = drafts[keyOf(path, file)];
    return draft !== undefined && isUnsaved(draft);
  };
}

export const isCompleteStep = (step: Step) =>
  stepSchema.safeParse(step).success;

export interface OpenDraft {
  draft: Draft;
  opened: OpenedYaml;
  unsaved: boolean;
  changedOutside: boolean;
  addSteps(steps: readonly Step[]): void;
  appendSteps(steps: readonly Step[]): void;
  changeStep(id: string, step: Step): void;
  removeStep(id: string): void;
  moveStep(id: string, to: number): void;
  changePhase(id: string, phase: StepPhase): void;
  select(id: string): void;
  selectLine(line: number): void;
  discard(): void;
  save(overwrite?: boolean): Promise<void>;
}

export type OpenedDraft =
  | { state: "loading" }
  | { state: "failed"; error: Error }
  | { state: "typescript"; source: string }
  | ({ state: "ready" } & OpenDraft);

export function useDraft(path: string, file: string): OpenedDraft {
  const call = useCall();
  const queries = useQueryClient();
  const refresh = useRefreshProject();
  const params = { path, file };
  const { queryKey } = useProjectQueryOptions()("test.open", params);
  const { data, error } = useProjectQuery("test.open", params);
  const { drafts, read, write } = useDraftStore();
  const key = keyOf(path, file);
  if (!data) {
    return error ? { state: "failed", error } : { state: "loading" };
  }
  if (data.written === "typescript") {
    return { state: "typescript", source: data.source };
  }
  const draft = currentDraft(drafts[key], data);
  const latest = () => currentDraft(read(key), data);
  const change = (edit: (draft: Draft) => Draft) => write(key, edit(latest()));
  return {
    state: "ready",
    draft,
    opened: data,
    unsaved: isUnsaved(draft),
    changedOutside: draft.version !== data.version,
    addSteps: (steps) => change((current) => withSteps(current, steps)),
    appendSteps: (steps) => change((current) => withStepsAtEnd(current, steps)),
    changeStep: (id, step) => change((current) => withStep(current, id, step)),
    removeStep: (id) => change((current) => withoutStep(current, id)),
    moveStep: (id, to) => change((current) => withMovedStep(current, id, to)),
    changePhase: (id, phase) =>
      change((current) => withPhase(current, id, phase)),
    select: (selected) => change((current) => ({ ...current, selected })),
    selectLine: (line) =>
      change((current) => withLineSelected(current, data, line)),
    discard: () => write(key, undefined),
    save: async (overwrite = false) => {
      const sent = latest();
      await queries.cancelQueries({ queryKey });
      try {
        const { version } = await call("test.save", {
          ...params,
          version: overwrite ? data.version : sent.version,
          steps: editedSteps(sent, !overwrite),
        });
        queries.setQueryData(queryKey, {
          ...data,
          version,
          steps: sent.steps.map(({ phase, step }) => ({ phase, step })),
        });
        write(key, savedDraft(latest(), sent, version));
      } finally {
        await refresh(path);
      }
    },
  };
}
