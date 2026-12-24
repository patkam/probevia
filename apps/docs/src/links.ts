import type { Locale } from "@probevia/ui/lib/locale";
import { webUrl } from "@probevia/ui/lib/site";
import type { NavKey } from "@probevia/ui/lib/text";

export function docPath(locale: Locale, slug?: string): string {
  return slug ? `/${locale}/${slug}/` : `/${locale}/`;
}

export function webPath(
  locale: Locale,
  page: "home" | "download" | "changelog",
): string {
  return page === "home"
    ? `${webUrl}/${locale}/`
    : `${webUrl}/${locale}/${page}/`;
}

export function navLinks(locale: Locale): Record<NavKey, string> {
  return {
    home: webPath(locale, "home"),
    docs: docPath(locale),
    download: webPath(locale, "download"),
    changelog: webPath(locale, "changelog"),
  };
}

export function languageLinks(slug?: string): Record<Locale, string> {
  return { th: docPath("th", slug), en: docPath("en", slug) };
}

export function footerLinks(locale: Locale) {
  return {
    download: webPath(locale, "download"),
    changelog: webPath(locale, "changelog"),
    quickStart: docPath(locale, "quick-start"),
    cli: docPath(locale, "cli"),
    mcp: docPath(locale, "mcp"),
  };
}
