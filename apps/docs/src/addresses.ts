import { type Language, linkWithLanguage, siteAddress } from "@probevia/ui";
import type { PageName } from "./pages";

const mustBeSet = Boolean(process.env.VERCEL);
const repository = "https://github.com/patkam/probevia";

export const docsAddress = siteAddress(
  "docs",
  process.env.NEXT_PUBLIC_DOCS_URL,
  mustBeSet,
);

export const webAddress = siteAddress(
  "web",
  process.env.NEXT_PUBLIC_WEB_URL,
  mustBeSet,
);

export const webLink = (language: Language, page = "") =>
  linkWithLanguage(`${webAddress}/${language}${page}`, language);

export const editLink = (language: Language, page: PageName) =>
  `${repository}/edit/main/apps/docs/content/docs/${language}/${page}.mdx`;

export { repository };
