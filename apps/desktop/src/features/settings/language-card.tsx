import { languages } from "@probevia/messages";
import { Monitor, Moon, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage, useSetLanguage } from "../../app/language.js";
import { themes } from "../../app/saved-state.js";
import { useSetTheme, useTheme } from "../../app/theme.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/segmented.js";
import { languageNames } from "../../i18n/index.js";

const themeIcons = { system: Monitor, light: Sun, dark: Moon } as const;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span aria-hidden>{label}</span>
      {children}
    </div>
  );
}

export function LanguageCard() {
  const { t } = useTranslation("settings");
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  const theme = useTheme();
  const setTheme = useSetTheme();
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold">{t("general")}</h2>
      <Row label={t("language")}>
        <Segmented
          label={t("language")}
          value={language}
          options={languages.map((value) => ({
            value,
            label: languageNames[value],
            lang: value,
          }))}
          onChange={setLanguage}
        />
      </Row>
      <Row label={t("theme")}>
        <Segmented
          label={t("theme")}
          value={theme}
          options={themes.map((value) => ({
            value,
            label: t(`themeName.${value}`),
            icon: themeIcons[value],
          }))}
          onChange={setTheme}
        />
      </Row>
    </Card>
  );
}
