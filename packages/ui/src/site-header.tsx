"use client";

import { Menu, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "./cn";
import type { Language } from "./language";
import { LanguageSwitch } from "./language-switch";
import { Logo } from "./logo";
import { type ThemeLabels, ThemeSwitch } from "./theme-switch";

export interface SiteLink {
  label: string;
  href: string;
  current?: boolean;
}

interface SiteHeaderProps {
  home: string;
  links: readonly SiteLink[];
  language: Language;
  path: string;
  labels: { menu: string; language: string; home: string; skip: string };
  themeLabels: ThemeLabels;
  children?: ReactNode;
}

export function SiteHeader({
  home,
  links,
  language,
  path,
  labels,
  themeLabels,
  children,
}: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const Icon = open ? X : Menu;
  return (
    <header className="sticky top-0 z-20 border-border border-b bg-background">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus:z-30 focus:bg-background focus:p-2"
      >
        {labels.skip}
      </a>
      <div className="mx-auto flex h-15 max-w-300 items-center gap-2 px-5">
        <a
          href={home}
          aria-label={labels.home}
          className="flex items-center gap-2 font-semibold sm:mr-3 text-foreground text-lg no-underline"
        >
          <Logo />
          <span>Probevia</span>
        </a>
        <nav
          id="site-menu"
          aria-label={labels.menu}
          className={cn(
            "flex-1 gap-0.5 md:flex",
            open
              ? "absolute inset-x-0 top-15 flex flex-col border-border border-b bg-background px-3 py-2 md:static md:flex-row md:border-0 md:p-0"
              : "hidden",
          )}
        >
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              aria-current={link.current ? "page" : undefined}
              className={cn(
                "rounded px-3 py-2.5 text-[15px] no-underline hover:bg-muted md:py-2",
                link.current
                  ? "font-medium text-accent-foreground"
                  : "text-foreground",
              )}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {children}
          <ThemeSwitch labels={themeLabels} />
          <LanguageSwitch
            language={language}
            path={path}
            label={labels.language}
          />
          <button
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={labels.menu}
            onClick={() => setOpen(!open)}
            className="flex size-11 items-center justify-center rounded hover:bg-muted md:hidden"
          >
            <Icon size={21} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
