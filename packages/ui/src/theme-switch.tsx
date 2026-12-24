"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { saveTheme, shownTheme, showTheme, type Theme } from "./theme";

const systemDark = () => matchMedia("(prefers-color-scheme: dark)");

function watchSystem(changed: () => void) {
  const system = systemDark();
  system.addEventListener("change", changed);
  return () => system.removeEventListener("change", changed);
}

export interface ThemeLabels {
  toLight: string;
  toDark: string;
}

export function ThemeSwitch({ labels }: { labels: ThemeLabels }) {
  const [theme, setTheme] = useState<Theme>("system");
  const system = useSyncExternalStore(
    watchSystem,
    () => systemDark().matches,
    () => false,
  );
  useEffect(() => setTheme(shownTheme()), []);
  const dark = theme === "system" ? system : theme === "dark";
  const Icon = dark ? Sun : Moon;
  const label = dark ? labels.toLight : labels.toDark;
  const toggle = () => {
    const opposite = dark ? "light" : "dark";
    const next = dark === system ? opposite : "system";
    showTheme(next);
    saveTheme(next);
    setTheme(next);
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggle}
      className="flex size-9 shrink-0 items-center justify-center rounded border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}
