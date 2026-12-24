import type { Language } from "@probevia/ui";

const locales = { th: "th-TH-u-ca-gregory", en: "en-GB" };

export function showDate(date: string, language: Language): string {
  return new Intl.DateTimeFormat(locales[language], {
    dateStyle: "long",
    timeZone: "Asia/Bangkok",
  }).format(new Date(date));
}
