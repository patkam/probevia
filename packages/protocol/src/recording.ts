import type { EngineMessage } from "@probevia/messages";
import type {
  ElementKind,
  Locator,
  SimpleLocator,
  Step,
} from "@probevia/schema";

export type RecordingStatus =
  "opening" | "recording" | "paused" | "picking" | "closed";

export type RecordingProblem =
  | "newTab"
  | "dialog"
  | "file"
  | "lostElement"
  | "weakLocator"
  | "blockedClick"
  | "password";

export interface Recording {
  path: string;
  status: RecordingStatus;
  steps: readonly Step[];
  recordedMs: number;
  problems: readonly RecordingProblem[];
  replayStopped?: { step: Step; message?: EngineMessage };
}

export interface PointedElement {
  kind: ElementKind;
  name: string;
}

export interface PickedElement extends PointedElement {
  locator: Locator;
  text: string;
  value?: string;
  visible: boolean;
  enabled: boolean;
  thumbnail?: string;
}

export interface LocatorTrial {
  count: number;
  better: SimpleLocator[];
}
