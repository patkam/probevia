import { isLocale, type Locale, locales } from "@probevia/ui/lib/locale";
import { notFound } from "next/navigation";

export type LocaleParams = { params: Promise<{ locale: string }> };

export function staticLocales() {
  return locales.map((locale) => ({ locale }));
}

export async function localeOf({ params }: LocaleParams): Promise<Locale> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return locale;
}
