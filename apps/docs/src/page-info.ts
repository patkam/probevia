import { type Language, languages } from "@probevia/ui";
import type { Metadata } from "next";
import { messagesOf } from "./messages";

interface PageInfo {
  language: Language;
  path: string;
  title: string;
  description: string;
}

export function pageInfo({
  language,
  path,
  title,
  description,
}: PageInfo): Metadata {
  const { site } = messagesOf(language).nav;
  const fullTitle = path ? `${title} · ${site}` : site;
  return {
    title: fullTitle,
    description,
    alternates: {
      canonical: `/${language}${path}`,
      languages: Object.fromEntries(
        languages.map((other) => [other, `/${other}${path}`]),
      ),
    },
    openGraph: {
      title: fullTitle,
      description,
      siteName: "Probevia",
      locale: language === "th" ? "th_TH" : "en_US",
      images: [`/screens/${language}/result-failed.webp`],
    },
  };
}
