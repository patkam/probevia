import { type Language, linkWithLanguage, siteAddress } from "@probevia/ui";

const mustBeSet = Boolean(process.env.VERCEL);

export const webAddress = siteAddress(
  "web",
  process.env.NEXT_PUBLIC_WEB_URL,
  mustBeSet,
);

export const docsAddress = siteAddress(
  "docs",
  process.env.NEXT_PUBLIC_DOCS_URL,
  mustBeSet,
);

export function docsLink(language: Language, page = ""): string {
  const path = page ? `/${language}/${page}` : `/${language}`;
  return linkWithLanguage(`${docsAddress}${path}`, language);
}
