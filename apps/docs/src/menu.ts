import type { Language, SiteLink } from "@probevia/ui";
import { readPage } from "./content";
import { messagesOf } from "./messages";
import { type SectionName, sections } from "./pages";

export interface MenuSection {
  name: SectionName;
  title: string;
  links: (SiteLink & { description: string })[];
}

export function menuOf(language: Language): MenuSection[] {
  return sections.map(({ name, pages }) => ({
    name,
    title: messagesOf(language).sections[name],
    links: pages.map((page) => {
      const { title, description } = readPage(language, page);
      return { label: title, href: `/${language}/${page}`, description };
    }),
  }));
}
