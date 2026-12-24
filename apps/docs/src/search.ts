import type { SearchEntry } from "./search-index";

export interface SearchResult {
  entry: SearchEntry;
  excerpt: string;
}

const maxResults = 8;
const excerptLength = 90;

const plain = (text: string) => text.toLowerCase().normalize("NFC");

function scoreOf(entry: SearchEntry, words: readonly string[]): number {
  const title = plain(entry.title);
  const heading = plain(entry.heading);
  const text = plain(entry.text);
  let score = 0;
  for (const word of words) {
    const inTitle = title.includes(word);
    const inHeading = heading.includes(word);
    if (!inTitle && !inHeading && !text.includes(word)) return 0;
    if (heading === word) score += 12;
    else if (inHeading) score += 6;
    if (inTitle) score += heading === "" ? 10 : 2;
    score += 1;
  }
  return score;
}

function excerptOf(text: string, word: string): string {
  const found = plain(text).indexOf(word);
  const start = Math.max(0, found - excerptLength / 3);
  const part = text.slice(start, start + excerptLength).trim();
  return `${start > 0 ? "…" : ""}${part}${start + excerptLength < text.length ? "…" : ""}`;
}

export function search(
  entries: readonly SearchEntry[],
  query: string,
): SearchResult[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return entries
    .map((entry) => ({ entry, score: scoreOf(entry, words) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map(({ entry }) => ({
      entry,
      excerpt: excerptOf(entry.text, words[0] ?? ""),
    }));
}
