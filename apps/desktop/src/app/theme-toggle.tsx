import { Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDark, useSetTheme } from "./theme.js";

export function ThemeToggle() {
  const { t } = useTranslation("layout");
  const dark = useDark();
  const setTheme = useSetTheme();
  const Icon = dark ? Sun : Moon;
  const label = t(dark ? "toLight" : "toDark");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="ml-auto flex size-7 shrink-0 items-center justify-center rounded text-soft hover:bg-hover-strong"
    >
      <Icon size={16} strokeWidth={1.8} aria-hidden />
    </button>
  );
}
