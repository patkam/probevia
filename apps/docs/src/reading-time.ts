import type { Language } from "@probevia/ui";

const wordsPerMinute = { th: 220, en: 200 };

export function minutesToRead(text: string, language: Language): number {
  const segments = new Intl.Segmenter(language, { granularity: "word" });
  const words = [...segments.segment(text)].filter((item) => item.isWordLike);
  return Math.max(1, Math.round(words.length / wordsPerMinute[language]));
}
