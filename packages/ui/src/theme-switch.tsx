"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { saveTheme, shownTheme, showTheme, type Theme, themes } from "./theme";

const icons = { system: Monitor, light: Sun, dark: Moon } as const;

export type ThemeLabels = Record<Theme | "label", string>;

export function ThemeSwitch({ labels }: { labels: ThemeLabels }) {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => setTheme(shownTheme()), []);
  const Icon = icons[theme];
  const choose = (next: Theme) => {
    showTheme(next);
    saveTheme(next);
    setTheme(next);
  };
  return (
    <span className="relative flex size-9 shrink-0 items-center justify-center rounded border border-border text-muted-foreground hover:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-accent-foreground has-focus-visible:outline-offset-2">
      <Icon size={17} aria-hidden="true" />
      <select
        aria-label={labels.label}
        title={labels.label}
        value={theme}
        onChange={({ target }) => choose(target.value as Theme)}
        className="absolute inset-0 cursor-pointer appearance-none bg-background text-foreground opacity-0"
      >
        {themes.map((option) => (
          <option key={option} value={option}>
            {labels[option]}
          </option>
        ))}
      </select>
    </span>
  );
}
