import type { Language } from "@probevia/messages";
import { useTranslation } from "react-i18next";
import { i18next } from "../i18n/index.js";
import { useAppState } from "./app-state.js";

export function useLanguage(): Language {
  const { i18n } = useTranslation();
  return i18n.language as Language;
}

export function useSetLanguage(): (language: Language) => void {
  const { update } = useAppState();
  return (language) => {
    void i18next.changeLanguage(language);
    update((state) => ({ ...state, language }));
  };
}
