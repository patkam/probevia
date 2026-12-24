import { LinkButton, languages, ThemeScript } from "@probevia/ui";
import type { Metadata } from "next";
import { messagesOf } from "../messages";
import "./globals.css";

export const metadata: Metadata = { title: "Probevia Docs" };

export default function NotFound() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>
        <main className="mx-auto grid max-w-150 gap-10 px-5 py-20">
          {languages.map((language) => {
            const { missing } = messagesOf(language);
            return (
              <section key={language} lang={language}>
                <h1 className="text-2xl">{missing.title}</h1>
                <p className="mt-2 text-muted-foreground">{missing.help}</p>
                <LinkButton href={`/${language}`} className="mt-4">
                  {missing.home}
                </LinkButton>
              </section>
            );
          })}
        </main>
      </body>
    </html>
  );
}
