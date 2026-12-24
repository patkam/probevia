"use client";

import { useState } from "react";
import { Logo } from "./Logo";
import { type Locale, locales, saveLocale } from "./locale";
import { githubUrl } from "./site";
import { chromeText, type NavKey, navKeys } from "./text";

const languageNames: Record<Locale, string> = { th: "ไทย", en: "EN" };

export type SiteHeaderProps = {
  locale: Locale;
  current?: NavKey;
  links: Record<NavKey, string>;
  languageLinks: Record<Locale, string>;
};

export function SiteHeader({
  locale,
  current,
  links,
  languageLinks,
}: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const text = chromeText[locale];
  return (
    <header className="site-header">
      <a className="skip" href="#content">
        {text.skip}
      </a>
      <div className="wrap bar">
        <Logo href={links.home} label={`Probevia ${text.nav.home}`} />
        <nav
          id="site-nav"
          className={open ? "site-nav open" : "site-nav"}
          aria-label="Probevia"
        >
          {navKeys.map((key) => (
            <a
              key={key}
              href={links[key]}
              aria-current={key === current ? "page" : undefined}
            >
              {text.nav[key]}
            </a>
          ))}
        </nav>
        <a className="ghost gh" href={githubUrl}>
          GitHub
        </a>
        <nav className="lang" aria-label={text.language}>
          {locales.map((code) => (
            <a
              key={code}
              href={languageLinks[code]}
              hrefLang={code}
              lang={code}
              aria-current={code === locale ? "true" : undefined}
              onClick={() => saveLocale(window.localStorage, code)}
            >
              {languageNames[code]}
            </a>
          ))}
        </nav>
        <button
          className="ghost menu"
          type="button"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen(!open)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M3 5h14M3 10h14M3 15h14"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          {text.menu}
        </button>
      </div>
    </header>
  );
}
