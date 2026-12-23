import { languages } from "@probevia/messages";
import { useTranslation } from "react-i18next";
import { useLanguage, useSetLanguage } from "../../app/language.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/segmented.js";
import { languageNames } from "../../i18n/index.js";

export function LanguageCard() {
  const { t } = useTranslation("settings");
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold">{t("general")}</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{t("language")}</span>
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
      </div>
    </Card>
  );
}
