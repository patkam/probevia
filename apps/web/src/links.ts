import type { Locale } from "@probevia/ui/lib/locale";
import { docsUrl } from "@probevia/ui/lib/site";
import type { NavKey } from "@probevia/ui/lib/text";

export type WebPage = "home" | "download" | "changelog";

export function pagePath(locale: Locale, page: WebPage): string {
  return page === "home" ? `/${locale}/` : `/${locale}/${page}/`;
}

export function docsPath(locale: Locale, slug?: string): string {
  return slug ? `${docsUrl}/${locale}/${slug}/` : `${docsUrl}/${locale}/`;
}

export function navLinks(locale: Locale): Record<NavKey, string> {
  return {
    home: pagePath(locale, "home"),
    docs: docsPath(locale),
    download: pagePath(locale, "download"),
    changelog: pagePath(locale, "changelog"),
  };
}

export function languageLinks(page: WebPage): Record<Locale, string> {
  return { th: pagePath("th", page), en: pagePath("en", page) };
}

export function footerLinks(locale: Locale) {
  return {
    download: pagePath(locale, "download"),
    changelog: pagePath(locale, "changelog"),
    quickStart: docsPath(locale, "quick-start"),
    cli: docsPath(locale, "cli"),
    mcp: docsPath(locale, "mcp"),
  };
}
