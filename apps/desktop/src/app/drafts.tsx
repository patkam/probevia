import type { StepPhase } from "@probevia/protocol";
import type { DataSource, Scalar, Step } from "@probevia/schema";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  currentDraft,
  type Draft,
  draftFrom,
  earlierText,
  editedSteps,
  type FlowDetails,
  isFlowFile,
  isUnsaved,
  newFlowFile,
  type OpenedSteps,
  redone,
  remembered,
  savedDraft,
  typedField,
  undone,
  withFlowName,
  withFoundParams,
  withLineSelected,
  withMovedStep,
  withoutStep,
  withParam,
  withPhase,
  withSelected,
  withStep,
  withStepBefore,
  withSteps,
  withStepsAtEnd,
} from "./draft-model.js";
import {
  useCall,
  useProjectQuery,
  useProjectQueryOptions,
  useRefreshProject,
} from "./engine.js";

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

export function useDiscardDraft(path: string): (file: string) => void {
  const { write } = useDraftStore();
  return (file) => write(keyOf(path, file), undefined);
}

export function useUnsavedCount(): number {
  return Object.values(useDraftStore().drafts).filter(isUnsaved).length;
}

const emptyFlow: OpenedSteps = {
  file: newFlowFile,
  name: "",
  version: "",
  text: "",
  steps: [],
  params: {},
};

export function useNewFlow(path: string) {
  const { drafts, write } = useDraftStore();
  const key = keyOf(path, newFlowFile);
  return {
    draft: drafts[key],
    start: (name: string) =>
      write(key, withFlowName(draftFrom(emptyFlow), name)),
  };
}

export interface FlowEditor extends FlowDetails {
  rename(name: string): void;
  setParam(name: string, value: Scalar | null | undefined): void;
}

export interface OpenDraft {
  draft: Draft;
  opened: OpenedSteps;
  variables: readonly string[];
  data?: DataSource;
  unsaved: boolean;
  changedOutside: boolean;
  flow?: FlowEditor;
  addSteps(steps: readonly Step[]): void;
  addStepBefore(id: string, step: Step): void;
  appendSteps(steps: readonly Step[]): void;
  changeStep(id: string, step: Step): void;
  removeStep(id: string): void;
  moveStep(id: string, to: number): void;
  changePhase(id: string, phase: StepPhase): void;
  select(id: string): void;
  selectLine(line: number): void;
  undo?: (() => void) | undefined;
  redo?: (() => void) | undefined;
  discard(): void;
  save(overwrite?: boolean): Promise<string>;
}

export type OpenedDraft =
  | { state: "loading" }
  | { state: "failed"; error: Error }
  | { state: "typescript"; source: string }
  | ({ state: "ready" } & OpenDraft);

function useOpened(path: string, file: string) {
  const queryOf = useProjectQueryOptions();
  const params = { path, file };
  const isFlow = isFlowFile(file);
  const isNew = file === newFlowFile;
  const testQuery = queryOf("test.open", params);
  const flowQuery = queryOf("flow.open", params);
  const test = useQuery({
    ...testQuery,
    enabled: testQuery.enabled === true && !isFlow,
  });
  const flow = useQuery({
    ...flowQuery,
    enabled: flowQuery.enabled === true && isFlow && !isNew,
  });
  if (isNew) return { data: emptyFlow, error: null, queryKey: undefined };
  return isFlow
    ? { data: flow.data, error: flow.error, queryKey: flowQuery.queryKey }
    : { data: test.data, error: test.error, queryKey: testQuery.queryKey };
}

function useSaveDraft(path: string) {
  const call = useCall();
  return async (sent: Draft, opened: OpenedSteps, overwrite: boolean) => {
    const { file } = opened;
    const earlier = earlierText(sent);
    const params = {
      path,
      file,
      version: overwrite ? opened.version : sent.version,
      ...(earlier === undefined ? {} : { earlier }),
    };
    const steps = editedSteps(sent, !overwrite);
    if (!sent.flow) {
      return { file, saved: await call("test.save", { ...params, steps }) };
    }
    const { name, params: values } = sent.flow;
    const flow = { name: name.trim(), params: values };
    if (file !== newFlowFile) {
      const saved = await call("flow.save", {
        ...params,
        ...flow,
        steps: steps.steps,
      });
      return { file, saved };
    }
    const created = await call("flow.create", {
      path,
      ...flow,
      steps: steps.steps.map(({ step }) => step),
    });
    return { file: created.file };
  };
}

export function useDraft(path: string, file: string): OpenedDraft {
  const queries = useQueryClient();
  const refresh = useRefreshProject();
  const saveDraft = useSaveDraft(path);
  const { data, error, queryKey } = useOpened(path, file);
  const { data: settings } = useProjectQuery("project.settings", { path });
  const { drafts, read, write } = useDraftStore();
  const key = keyOf(path, file);
  if (!data) {
    return error ? { state: "failed", error } : { state: "loading" };
  }
  if ("written" in data && data.written === "typescript") {
    return { state: "typescript", source: data.source };
  }
  const opened: OpenedSteps = data;
  const draft = currentDraft(drafts[key], opened);
  const latest = () => currentDraft(read(key), opened);
  const isKnown = (name: string) =>
    settings?.environments.some(({ variables }) =>
      Object.hasOwn(variables, name),
    ) ?? false;
  const move = (edit: (draft: Draft) => Draft) => write(key, edit(latest()));
  const change = (
    edit: (draft: Draft) => Draft,
    typing?: (draft: Draft) => string | undefined,
  ) =>
    move((current) =>
      remembered(
        current,
        withFoundParams(current, edit(current), isKnown),
        typing?.(current),
      ),
    );
  const changeStep = (id: string, step: Step) =>
    change(
      (current) => withStep(current, id, step),
      (current) => {
        const former = current.steps.find((item) => item.id === id);
        const field = former && typedField(former.step, step);
        return field === undefined ? undefined : `${id}${field}`;
      },
    );
  const flow = draft.flow && {
    ...draft.flow,
    rename: (name: string) =>
      change(
        (current) => withFlowName(current, name),
        (current) => typedField({ name: current.flow?.name }, { name }),
      ),
    setParam: (name: string, value: Scalar | null | undefined) =>
      change(
        (current) => withParam(current, name, value),
        (current) => {
          const former = current.flow?.params[name];
          if (value === undefined || former === undefined) return undefined;
          const field = typedField(
            { [name]: former ?? "" },
            { [name]: value ?? "" },
          );
          return field === undefined ? undefined : `param${field}`;
        },
      ),
  };
  return {
    state: "ready",
    draft,
    opened,
    variables: draft.flow
      ? Object.keys(draft.flow.params)
      : "variables" in data
        ? data.variables
        : [],
    ...("data" in data && data.data ? { data: data.data } : {}),
    unsaved: isUnsaved(draft),
    changedOutside: draft.version !== opened.version,
    ...(flow ? { flow } : {}),
    addSteps: (steps) => change((current) => withSteps(current, steps)),
    addStepBefore: (id, step) =>
      change((current) => withStepBefore(current, id, step)),
    appendSteps: (steps) => change((current) => withStepsAtEnd(current, steps)),
    changeStep,
    removeStep: (id) => change((current) => withoutStep(current, id)),
    moveStep: (id, to) => change((current) => withMovedStep(current, id, to)),
    changePhase: (id, phase) =>
      change((current) => withPhase(current, id, phase)),
    select: (id) => move((current) => withSelected(current, id)),
    selectLine: (line) =>
      move((current) => withLineSelected(current, opened, line)),
    undo: draft.past.length > 0 ? () => move(undone) : undefined,
    redo: draft.future.length > 0 ? () => move(redone) : undefined,
    discard: () => write(key, undefined),
    save: async (overwrite = false) => {
      const sent = latest();
      if (queryKey) await queries.cancelQueries({ queryKey });
      try {
        const { file: written, saved } = await saveDraft(
          sent,
          opened,
          overwrite,
        );
        if (saved && queryKey) {
          queries.setQueryData(queryKey, {
            ...opened,
            ...saved,
            ...(sent.flow
              ? { name: sent.flow.name.trim(), params: sent.flow.params }
              : {}),
            steps: sent.steps.map(({ phase, step }) => ({ phase, step })),
          });
        }
        write(key, saved && savedDraft(latest(), sent, saved));
        return written;
      } finally {
        await refresh(path);
      }
    },
  };
}
