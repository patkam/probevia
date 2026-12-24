import type { Locator } from "@probevia/schema";
import { createContext, useContext } from "react";
import { useCall } from "../../app/engine.js";
import { useRecording } from "../../app/recording.js";

interface DebugTrial {
  canTry: boolean;
}

export const DebugTrialContext = createContext<DebugTrial | undefined>(
  undefined,
);

export function useLocatorTrial() {
  const call = useCall();
  const debug = useContext(DebugTrialContext);
  const { current } = useRecording();
  const { purpose, recording } = current;
  const method = debug ? "debug.tryLocator" : "record.tryLocator";
  return {
    canTry: debug
      ? debug.canTry
      : purpose.for === "point" && recording?.status === "paused",
    tryLocator: (locator: Locator) => call(method, { locator }),
  };
}
