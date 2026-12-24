import { useSyncExternalStore } from "react";
import { useAppState } from "./app-state.js";
import { usePlatform } from "./platform.js";
import type { Theme } from "./saved-state.js";

export function showTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function useTheme(): Theme {
  return useAppState().saved.theme ?? "system";
}

const systemDark = () => matchMedia("(prefers-color-scheme: dark)");

function watchSystem(changed: () => void) {
  const system = systemDark();
  system.addEventListener("change", changed);
  return () => system.removeEventListener("change", changed);
}

export function useDark(): boolean {
  const theme = useTheme();
  const system = useSyncExternalStore(watchSystem, () => systemDark().matches);
  return theme === "system" ? system : theme === "dark";
}

export function useSetTheme(): (theme: Theme) => void {
  const { update } = useAppState();
  const platform = usePlatform();
  return (theme) => {
    showTheme(theme);
    void platform.setTheme(theme).catch(() => undefined);
    update((state) => ({ ...state, theme }));
  };
}
