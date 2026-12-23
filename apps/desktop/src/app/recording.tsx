import type {
  EngineEvent,
  ParamsOf,
  PickedElement,
  PointedElement,
  Recording,
} from "@probevia/protocol";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useReducer,
} from "react";
import { useCall, useEngine } from "./engine.js";

type Resting = "recording" | "paused";

export type RecordingPurpose =
  | { for: "newTest" }
  | { for: "newFlow" }
  | { for: "append"; file: string }
  | { for: "point"; file: string };

export interface CurrentRecording {
  name: string;
  purpose: RecordingPurpose;
  recording?: Recording;
  receivedAt: number;
  resting: Resting;
  pointed?: PointedElement;
  picked?: PickedElement;
  pickCount: number;
}

type Change =
  | { type: "started"; name: string; purpose: RecordingPurpose }
  | { type: "renamed"; name: string }
  | { type: "forgotten" }
  | { type: "pickClosed" };

const nothing: CurrentRecording = {
  name: "",
  purpose: { for: "newTest" },
  receivedAt: 0,
  resting: "recording",
  pickCount: 0,
};

function follow(
  { recording: previous, ...current }: CurrentRecording,
  recording: Recording,
): CurrentRecording {
  const { status } = recording;
  const isResting = status === "recording" || status === "paused";
  const { picked: _, ...withoutPicked } = current;
  const startsPicking = status === "picking" && previous?.status !== "picking";
  return {
    ...(startsPicking ? withoutPicked : current),
    recording,
    receivedAt: Date.now(),
    ...(isResting ? { resting: status } : {}),
  };
}

function reduce(
  current: CurrentRecording,
  change: Change | EngineEvent,
): CurrentRecording {
  switch (change.type) {
    case "started":
      return { ...nothing, name: change.name, purpose: change.purpose };
    case "renamed":
      return { ...current, name: change.name };
    case "forgotten":
      return nothing;
    case "recordingChanged":
      return follow(current, change.recording);
    case "elementPointed": {
      const { pointed: _, ...others } = current;
      return change.element ? { ...others, pointed: change.element } : others;
    }
    case "elementPicked": {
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

interface RecordingActions {
  start(
    name: string,
    params: ParamsOf<"record.start">,
    purpose: RecordingPurpose,
  ): Promise<void>;
  rename(name: string): void;
  forget(): void;
  closePick(): void;
}

interface RecordingContextValue extends RecordingActions {
  current: CurrentRecording;
}

const RecordingContext = createContext<RecordingContextValue | undefined>(
  undefined,
);

export function RecordingProvider({ children }: { children: ReactNode }) {
  const { status, onEvent } = useEngine();
  const call = useCall();
  const [current, send] = useReducer(reduce, nothing);
  useEffect(() => onEvent(send), [onEvent]);
  useEffect(() => {
    if (status.phase !== "ready") send({ type: "forgotten" });
  }, [status.phase]);
  const value: RecordingContextValue = {
    current,
    start: async (name, params, purpose) => {
      send({ type: "started", name, purpose });
      try {
        await call("record.start", params);
      } catch (error) {
        send({ type: "forgotten" });
        throw error;
      }
    },
    rename: (name) => send({ type: "renamed", name }),
    forget: () => send({ type: "forgotten" }),
    closePick: () => send({ type: "pickClosed" }),
  };
  return <RecordingContext value={value}>{children}</RecordingContext>;
}

export function useRecording(): RecordingContextValue {
  const recording = useContext(RecordingContext);
  if (!recording) throw new Error("no recording provider");
  return recording;
}
