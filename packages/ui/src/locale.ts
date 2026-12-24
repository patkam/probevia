export const locales = ["th", "en"] as const;

export type Locale = (typeof locales)[number];

export const languageKey = "pv-lang";

export function isLocale(value: unknown): value is Locale {
  return locales.some((locale) => locale === value);
}

export function pickLocale(
  saved: string | null,
  languages: readonly string[],
): Locale {
  if (isLocale(saved)) return saved;
  const first = languages[0]?.toLowerCase() ?? "";
  return first.startsWith("th") ? "th" : "en";
}

export function swapLocale(path: string, to: Locale): string {
  const [, first, ...rest] = path.split("/");
  if (!isLocale(first)) return `/${to}/`;
  return ["", to, ...rest].join("/");
}

export function readSavedLocale(storage: Pick<Storage, "getItem">) {
  try {
    return storage.getItem(languageKey);
  } catch {
    return null;
  }
}

export function saveLocale(
  storage: Pick<Storage, "setItem">,
  locale: Locale,
): void {
  try {
    storage.setItem(languageKey, locale);
  } catch {}
}
