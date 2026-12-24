export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

export const themeKey = "probevia-theme";
export const themeParam = "theme";

export function isTheme(value: unknown): value is Theme {
  return themes.includes(value as Theme);
}

export function shownTheme(): Theme {
  const { theme } = document.documentElement.dataset;
  return isTheme(theme) ? theme : "system";
}

export function showTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    return;
  }
}

export const themeScript = `(() => {
  const root = document.documentElement;
  const show = (theme) => {
    if (${JSON.stringify(themes)}.includes(theme)) root.dataset.theme = theme;
  };
  try {
    show(localStorage.getItem(${JSON.stringify(themeKey)}));
  } catch {}
  show(new URLSearchParams(location.search).get(${JSON.stringify(themeParam)}));
})();`;
