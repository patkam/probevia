import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAppState } from "./app-state.js";
import { type NewVersion, usePlatform } from "./platform.js";

const checkEveryMs = 24 * 3_600_000;

export type UpdateState =
  | { phase: "idle" | "checking" | "newest" | "unreachable" }
  | { phase: "found" | "failed"; found: NewVersion }
  | { phase: "installing"; found: NewVersion; percent?: number };

interface Updates {
  version: string | undefined;
  canUpdate: boolean;
  state: UpdateState;
  checksByItself: boolean;
  setChecksByItself(value: boolean): void;
  check(): Promise<void>;
  install(): Promise<void>;
}

const UpdatesContext = createContext<Updates | undefined>(undefined);

const isInstalling = ({ phase }: UpdateState) => phase === "installing";

export function UpdatesProvider({ children }: { children: ReactNode }) {
  const platform = usePlatform();
  const { saved, update } = useAppState();
  const [app, setApp] = useState({
    version: undefined as string | undefined,
    canUpdate: false,
  });
  const [state, setState] = useState<UpdateState>({ phase: "idle" });
  const checksByItself = saved.checkForUpdates ?? true;

  useEffect(() => {
    platform.appVersion().then(setApp, () => undefined);
  }, [platform]);

  const checkQuietly = useCallback(async () => {
    const found = await platform.findUpdate().catch(() => undefined);
    if (found) {
      setState((now) => (isInstalling(now) ? now : { phase: "found", found }));
    }
  }, [platform]);

  const watches = app.canUpdate && checksByItself;
  useEffect(() => {
    if (!watches) return;
    void checkQuietly();
    const timer = setInterval(() => void checkQuietly(), checkEveryMs);
    return () => clearInterval(timer);
  }, [watches, checkQuietly]);

  const value = useMemo(
    (): Updates => ({
      ...app,
      state,
      checksByItself,
      setChecksByItself: (checkForUpdates) =>
        update((former) => ({ ...former, checkForUpdates })),
      check: async () => {
        setState({ phase: "checking" });
        try {
          const found = await platform.findUpdate();
          setState(found ? { phase: "found", found } : { phase: "newest" });
        } catch {
          setState({ phase: "unreachable" });
        }
      },
      install: async () => {
        if (state.phase !== "found" && state.phase !== "failed") return;
        const { found } = state;
        setState({ phase: "installing", found });
        try {
          await platform.installUpdate(({ received, total }) => {
            if (!total) return;
            const percent = Math.floor((received / total) * 100);
            setState({ phase: "installing", found, percent });
          });
        } catch {
          setState({ phase: "failed", found });
        }
      },
    }),
    [app, state, checksByItself, platform, update],
  );
  return <UpdatesContext value={value}>{children}</UpdatesContext>;
}

export function useUpdates(): Updates {
  const updates = useContext(UpdatesContext);
  if (!updates) throw new Error("no updates provider");
  return updates;
}
