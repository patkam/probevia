import type { Language, SiteLink } from "@probevia/ui";
import { docsLink } from "./addresses";

export type PageName = "home" | "download" | "changelog";
export type MenuName = PageName | "docs";

interface MenuItem {
  name: MenuName;
  href: (language: Language) => string;
}

export const menu: readonly MenuItem[] = [
  { name: "home", href: (language) => `/${language}` },
  { name: "docs", href: (language) => docsLink(language) },
  { name: "download", href: (language) => `/${language}/download` },
  { name: "changelog", href: (language) => `/${language}/changelog` },
];

export function menuLinks(
  language: Language,
  current: MenuName,
  labelOf: (name: MenuName) => string,
): SiteLink[] {
  return menu.map(({ name, href }) => ({
    label: labelOf(name),
    href: href(language),
    current: name === current,
  }));
}
