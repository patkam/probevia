import {
  LanguageRedirect,
  LinkButton,
  languageNames,
  languages,
} from "@probevia/ui";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Probevia Docs" };

export default function StartPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-300 items-center justify-center gap-3 px-5">
      <LanguageRedirect />
      {languages.map((language) => (
        <LinkButton
          key={language}
          href={`/${language}`}
          hrefLang={language}
          lang={language}
          variant="outline"
        >
          {languageNames[language]}
        </LinkButton>
      ))}
    </main>
  );
}
