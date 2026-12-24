import { useAppState } from "./app-state.js";
import { usePlatform } from "./platform.js";
import type { Theme } from "./saved-state.js";

export function showTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function useTheme(): Theme {
  return useAppState().saved.theme ?? "system";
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
