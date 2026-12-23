import type { Language } from "@probevia/messages";
import { useTranslation } from "react-i18next";
import { useLanguage } from "./language.js";

const locales: Readonly<Record<Language, string>> = {
  th: "th-TH-u-ca-gregory",
  en: "en-GB",
};

const units = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
] as const;

const absoluteAfterMs = 7 * 86_400_000;

export function useFormat() {
  const { t } = useTranslation("runs");
  const locale = locales[useLanguage()];
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  const localDay = (day: string) => new Date(`${day}T00:00`);
  return {
    date,
    day: (day: string) =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
      }).format(localDay(day)),
    dayOfMonth: (day: string) => localDay(day).getDate(),
    ago: (iso: string) => {
      const passed = Date.now() - Date.parse(iso);
      if (passed >= absoluteAfterMs) return date(iso);
      const [unit, size] = units.find(([, ms]) => passed >= ms) ?? [
        "minute",
        60_000,
      ];
      return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
        -Math.floor(passed / size),
        unit,
      );
    },
    duration: (ms: number) => {
      const number = new Intl.NumberFormat(locale, {
        maximumFractionDigits: 1,
      });
      if (ms < 1000) return t("ms", { value: number.format(Math.round(ms)) });
      const seconds = Math.round(ms / 1000);
      return seconds < 60
        ? t("seconds", { value: number.format(ms / 1000) })
        : t("minutes", {
            minutes: number.format(Math.floor(seconds / 60)),
            seconds: seconds % 60,
          });
    },
  };
}
