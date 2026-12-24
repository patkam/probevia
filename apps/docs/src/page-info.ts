import { type Language, languages } from "@probevia/ui";
import type { Metadata } from "next";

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
  const fullTitle = `${title} · Probevia Docs`;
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
