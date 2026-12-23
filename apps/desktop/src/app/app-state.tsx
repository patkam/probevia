import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePlatform } from "./platform.js";
import type { SavedProject, SavedState } from "./saved-state.js";
import { withoutProject, withProject } from "./saved-state.js";

interface AppState {
  saved: SavedState;
  current: SavedProject | undefined;
  update(change: (state: SavedState) => SavedState): void;
  addProject(project: SavedProject): void;
  openProject(path: string): void;
  renameProject(path: string, name: string): void;
  removeProject(path: string): void;
  chooseEnvironment(path: string, environment: string): void;
}

const AppStateContext = createContext<AppState | undefined>(undefined);

export function AppStateProvider({
  initial,
  children,
}: {
  initial: SavedState;
  children: ReactNode;
}) {
  const platform = usePlatform();
  const [saved, setSaved] = useState(initial);
  const latest = useRef(initial);
  const update = useCallback(
    (change: (state: SavedState) => SavedState) => {
      const next = change(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      setSaved(next);
      void platform.saveState(next);
    },
    [platform],
  );
  const value = useMemo(
    (): AppState => ({
      saved,
      current: saved.projects.find(({ path }) => path === saved.current),
      update,
      addProject: (project) =>
        update((state) => ({
          ...withProject(state, project),
          current: project.path,
        })),
      openProject: (path) => update((state) => ({ ...state, current: path })),
      renameProject: (path, name) =>
        update((state) =>
          state.projects.some(
            (project) => project.path === path && project.name !== name,
          )
            ? withProject(state, { path, name })
            : state,
        ),
      removeProject: (path) => update((state) => withoutProject(state, path)),
      chooseEnvironment: (path, environment) =>
        update((state) => ({
          ...state,
          environments: { ...state.environments, [path]: environment },
        })),
    }),
    [saved, update],
  );
  return <AppStateContext value={value}>{children}</AppStateContext>;
}

export function useAppState(): AppState {
  const state = useContext(AppStateContext);
  if (!state) throw new Error("no app state");
  return state;
}
