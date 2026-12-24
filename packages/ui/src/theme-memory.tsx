"use client";

import { useEffect } from "react";
import { languageParam } from "./language";
import { isTheme, saveTheme, themeParam, themeScript } from "./theme";

export function ThemeScript() {
  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script has to choose the colours before the page is painted
    <script dangerouslySetInnerHTML={{ __html: themeScript }} />
  );
}

const linkEvents = ["click", "auxclick", "contextmenu"] as const;

function addTheme({ target }: Event) {
  const { theme } = document.documentElement.dataset;
  const link = target instanceof Element && target.closest("a");
  if (!link || !isTheme(theme)) return;
  const url = new URL(link.href);
  if (!url.searchParams.has(languageParam)) return;
  url.searchParams.set(themeParam, theme);
  link.href = url.href;
}

export function ThemeFromLink() {
  useEffect(() => {
    const url = new URL(location.href);
    const theme = url.searchParams.get(themeParam);
    if (isTheme(theme)) {
      saveTheme(theme);
      url.searchParams.delete(themeParam);
      history.replaceState(history.state, "", url);
    }
    for (const name of linkEvents) document.addEventListener(name, addTheme);
    return () => {
      for (const name of linkEvents) {
        document.removeEventListener(name, addTheme);
      }
    };
  }, []);
  return null;
}
