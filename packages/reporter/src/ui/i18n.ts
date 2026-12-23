import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { reportTexts } from "./texts.js";

export const languages = { th: "ไทย", en: "English" } as const;

const { lang } = document.documentElement;

i18next.use(initReactI18next).init({
  lng: Object.hasOwn(languages, lang) ? lang : "th",
  fallbackLng: "th",
  resources: { th: { report: reportTexts.th }, en: { report: reportTexts.en } },
  defaultNS: "report",
  interpolation: { escapeValue: false },
});

export default i18next;
