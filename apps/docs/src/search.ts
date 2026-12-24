import type { Locale } from "@probevia/ui/lib/locale";
import { type DocId, docPages, type Section } from "./pages";

export type SearchEntry = {
  id: DocId;
  section: Section;
  title: string;
  summary: string;
  text: string;
};

export function plainText(mdx: string): string {
  return mdx
    .replace(/```[\w-]*\n([\s\S]*?)```/g, " $1 ")
    .replace(/<[^>]*?\btitle="([^"]*)"[^>]*>/g, " $1 ")
    .replace(/<[^>]*?\bq="([^"]*)"[^>]*>/g, " $1 ")
    .replace(/<[^>]*?\bname="([^"]*)"[^>]*>/g, " $1 ")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*_>#|]/g, " ")
    .replace(/^\s*-{3,}\s*$/gm, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchEntries(
  locale: Locale,
  read: (id: DocId) => string,
): SearchEntry[] {
  return docPages.map((page) => ({
    id: page.id,
    section: page.section,
    title: page.title[locale],
    summary: page.summary[locale],
    text: plainText(read(page.id)),
  }));
}

export function normalise(text: string): string {
  return text.normalize("NFC").toLocaleLowerCase();
}

export function findPages(
  entries: SearchEntry[],
  query: string,
): SearchEntry[] {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;
  const score = (entry: SearchEntry) => {
    const title = normalise(`${entry.title} ${entry.summary}`);
    const body = normalise(entry.text);
    let total = 0;
    for (const word of words) {
      if (title.includes(word)) total += 3;
      else if (body.includes(word)) total += 1;
      else return 0;
    }
    return total;
  };
  return entries
    .map((entry) => ({ entry, score: score(entry) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.entry);
}
