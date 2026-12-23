import { type Language, translate } from "@probevia/messages";
import { useTranslation } from "react-i18next";

export function useEngineText(): (text: string) => string {
  const { i18n } = useTranslation("report");
  return (text) => translate(text, i18n.language as Language);
}
