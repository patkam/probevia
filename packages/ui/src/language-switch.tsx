"use client";

import { cn } from "./cn";
import {
  type Language,
  languageNames,
  languages,
  pathInLanguage,
  saveLanguage,
} from "./language";

interface LanguageSwitchProps {
  language: Language;
  path: string;
  label: string;
}

export function LanguageSwitch({ language, path, label }: LanguageSwitchProps) {
  return (
    <nav
      aria-label={label}
      className="flex shrink-0 overflow-hidden rounded border border-border"
    >
      {languages.map((option) => (
        <a
          key={option}
          href={pathInLanguage(path, option)}
          hrefLang={option}
          lang={option}
          aria-label={option === "th" ? languageNames.th : "EN English"}
          aria-current={option === language ? "true" : undefined}
          onClick={() => saveLanguage(option)}
          className={cn(
            "flex min-h-9 items-center px-2.5 text-sm no-underline",
            option === language
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted",
          )}
        >
          {option === "th" ? languageNames.th : "EN"}
        </a>
      ))}
    </nav>
  );
}
