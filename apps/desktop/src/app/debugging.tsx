import type {
  Debugging,
  EngineEvent,
  ParamsOf,
  PickedElement,
  PointedElement,
  StepPlace,
} from "@probevia/protocol";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useReducer,
  useState,
} from "react";
import {
  changesSince,
  draftStepAt,
  placedSteps,
  type StartedStep,
} from "./debug-model.js";
import type { DraftStep } from "./draft-model.js";
import type { OpenDraft } from "./drafts.js";
import { useCall, useEngine } from "./engine.js";
import { useAttempt } from "./failures.js";

interface CurrentDebug {
  debug?: Debugging;
  started: readonly StartedStep[];
  pointed?: PointedElement;
  picked?: PickedElement;
  pickCount: number;
}

type Change =
  | { type: "started"; started: readonly StartedStep[] }
  | { type: "forgotten" }
  | { type: "pickClosed" };

const nothing: CurrentDebug = { started: [], pickCount: 0 };

function reduce(
  current: CurrentDebug,
  change: Change | EngineEvent,
): CurrentDebug {
  switch (change.type) {
    case "started":
      return { ...nothing, started: change.started };
    case "forgotten":
      return nothing;
    case "debugChanged": {
      const { debug } = change;
      if (debug.status === "closed" && !debug.error) return nothing;
      const { picked: _, pointed: __, ...others } = current;
      return debug.status === "paused" || debug.status === "done"
        ? { ...current, debug }
        : { ...others, debug };
    }
    case "debugPointed": {
      const { pointed: _, ...others } = current;
      return change.element ? { ...others, pointed: change.element } : others;
    }
    case "debugPicked": {
      const { pointed: _, picked: __, ...others } = current;
      const pickCount = current.pickCount + 1;
      return change.element
        ? { ...others, pickCount, picked: change.element }
        : others;
    }
    case "pickClosed": {
      const { picked: _, ...others } = current;
      return others;
    }
    default:
      return current;
  }
}

type StartParams = Omit<ParamsOf<"debug.start">, "breakpoints"> &
  Partial<Pick<ParamsOf<"debug.start">, "breakpoints">>;
type Breakpoints = Readonly<Record<string, ReadonlySet<string>>>;

interface DebugContextValue {
  current: CurrentDebug;
  breakpoints: Breakpoints;
  setBreakpoints(key: string, ids: ReadonlySet<string>): void;
  start(params: StartParams, steps: readonly DraftStep[]): Promise<void>;
  forget(): void;
  closePick(): void;
}

const DebugContext = createContext<DebugContextValue | undefined>(undefined);

const keyOf = (path: string, file: string) => `${path}\n${file}`;

const none: ReadonlySet<string> = new Set();

const placesOf = (
  started: readonly StartedStep[],
  ids: ReadonlySet<string>,
): StepPlace[] =>
  started
    .filter(({ id }) => ids.has(id))
    .map(({ phase, index }) => ({ phase, index }));

export function DebugProvider({ children }: { children: ReactNode }) {
  const { status, onEvent } = useEngine();
  const call = useCall();
  const [current, send] = useReducer(reduce, nothing);
  const [breakpoints, setAll] = useState<Breakpoints>({});
  useEffect(() => onEvent(send), [onEvent]);
  useEffect(() => {
    if (status.phase !== "ready") send({ type: "forgotten" });
  }, [status.phase]);
  const value: DebugContextValue = {
    current,
    breakpoints,
    setBreakpoints: (key, ids) => setAll((all) => ({ ...all, [key]: ids })),
    start: async (params, steps) => {
      const started = placedSteps(steps);
      const ids = breakpoints[keyOf(params.path, params.file)] ?? none;
      send({ type: "started", started });
      try {
        await call("debug.start", {
          breakpoints: placesOf(started, ids),
          ...params,
        });
      } catch (error) {
        send({ type: "forgotten" });
        throw error;
      }
    },
    forget: () => send({ type: "forgotten" }),
    closePick: () => send({ type: "pickClosed" }),
  };
  return <DebugContext value={value}>{children}</DebugContext>;
}

export function useDebugging(): DebugContextValue {
  const debugging = useContext(DebugContext);
  if (!debugging) throw new Error("no debug provider");
  return debugging;
}

export function useDebugOf(path: string, editor: OpenDraft) {
  const call = useCall();
  const attempt = useAttempt();
  const { current, breakpoints, setBreakpoints, forget, closePick } =
    useDebugging();
  const { file } = editor.opened;
  const { steps } = editor.draft;
  const { debug, started, pointed, picked, pickCount } = current;
  const shown = debug?.path === path && debug.file === file ? debug : undefined;
  const isOpen = shown !== undefined && shown.status !== "closed";
  const isPaused = shown?.status === "paused";
  const key = keyOf(path, file);
  const stops = breakpoints[key] ?? none;
  const next =
    shown?.next && isOpen ? draftStepAt(started, steps, shown.next) : undefined;
  const passed = new Set(
    (isOpen ? shown.passed : []).map(
      (place) => draftStepAt(started, steps, place)?.id,
    ),
  );
  const since = changesSince(started, steps, shown?.passed ?? []);
  const at = started.findIndex(
    ({ phase, index }) =>
      phase === shown?.next?.phase && index === shown.next.index,
  );
  const hasStopAhead = started.slice(at + 1).some(({ id }) => stops.has(id));
  return {
    debug: shown,
    isOpen,
    isPaused,
    isWaiting: isPaused || shown?.status === "done",
    next,
    passed,
    stops,
    hasStopAhead,
    canResume: isPaused && since.isComplete,
    isComplete: since.isComplete,
    needsRestart: since.needsRestart,
    pointed,
    picked,
    pickCount,
    closePick,
    toggleStop: (id: string) => {
      const ids = new Set(stops);
      if (!ids.delete(id)) ids.add(id);
      setBreakpoints(key, ids);
      if (!isOpen) return;
      void attempt(() =>
        call("debug.breakpoints", { breakpoints: placesOf(started, ids) }),
      );
    },
    resume: (until: ParamsOf<"debug.resume">["until"]) =>
      attempt(() => call("debug.resume", { until, changes: since.changes })),
    pick: (picking: boolean) => attempt(() => call("debug.pick", { picking })),
    stop: () =>
      attempt(async () => {
        if (isOpen) await call("debug.stop", {});
        forget();
      }),
  };
}

export type DebugOf = ReturnType<typeof useDebugOf>;
