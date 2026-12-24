"use client";

import { useEffect } from "react";
import { pickLocale, readSavedLocale } from "./locale";

export type LanguageRedirectProps = {
  go?: (path: string) => void;
};

export function LanguageRedirect({
  go = (path) => window.location.replace(path),
}: LanguageRedirectProps) {
  useEffect(() => {
    const locale = pickLocale(
      readSavedLocale(window.localStorage),
      navigator.languages ?? [navigator.language],
    );
    go(`/${locale}/`);
  }, [go]);
  return (
    <main id="content" className="wrap ph">
      <p>
        <a href="/th/" hrefLang="th" lang="th">
          ภาษาไทย
        </a>
        {" · "}
        <a href="/en/" hrefLang="en" lang="en">
          English
        </a>
      </p>
    </main>
  );
}
