export const languages = ["th", "en"] as const;
export type Language = (typeof languages)[number];

export const languageNames: Record<Language, string> = {
  th: "ไทย",
  en: "English",
};

export const languageKey = "probevia-language";
export const languageParam = "lang";

export function isLanguage(value: unknown): value is Language {
  return languages.includes(value as Language);
}

export function otherLanguage(language: Language): Language {
  return language === "th" ? "en" : "th";
}

export function chooseLanguage(
  saved: string | null,
  preferred: readonly string[],
): Language {
  if (isLanguage(saved)) return saved;
  const known = preferred
    .map((tag) => tag.slice(0, 2).toLowerCase())
    .find(isLanguage);
  return known ?? "en";
}

export function pathInLanguage(path: string, language: Language): string {
  const rest = path.replace(/^\/(th|en)(?=\/|$)/, "");
  return `/${language}${rest === "/" ? "" : rest}`;
}

export function linkWithLanguage(url: string, language: Language): string {
  const [address = "", anchor] = url.split("#");
  const query = `${address.includes("?") ? "&" : "?"}${languageParam}=${language}`;
  return `${address}${query}${anchor === undefined ? "" : `#${anchor}`}`;
}

export function readSavedLanguage(): string | null {
  try {
    return localStorage.getItem(languageKey);
  } catch {
    return null;
  }
}

export function saveLanguage(language: Language): void {
  try {
    localStorage.setItem(languageKey, language);
  } catch {
    return;
  }
}
