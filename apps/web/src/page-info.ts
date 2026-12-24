import { type Language, languages } from "@probevia/ui";
import type { Metadata } from "next";
import { type Messages, messagesOf } from "./messages";
import type { PageName } from "./navigation";

const pathOf = (language: Language, page: PageName) =>
  page === "home" ? `/${language}` : `/${language}/${page}`;

export function pageInfo(page: PageName) {
  return async ({
    params,
  }: {
    params: Promise<{ locale: string }>;
  }): Promise<Metadata> => {
    const language = (await params).locale as Language;
    const messages: Messages = messagesOf(language);
    const { title, description } = messages[page];
    const fullTitle = title.includes("Probevia")
      ? title
      : `${title} · Probevia`;
    return {
      title: fullTitle,
      description,
      alternates: {
        canonical: pathOf(language, page),
        languages: {
          ...Object.fromEntries(
            languages.map((other) => [other, pathOf(other, page)]),
          ),
          "x-default": "/",
        },
      },
      openGraph: {
        title: fullTitle,
        description,
        siteName: "Probevia",
        locale: language === "th" ? "th_TH" : "en_US",
        images: [`/screens/result-${language}.webp`],
      },
      twitter: { card: "summary_large_image" },
    };
  };
}
