import { type Language, languages } from "@probevia/messages";
import { reportTexts } from "@probevia/reporter/ui";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import enCommon from "./en/common.json";
import enDashboard from "./en/dashboard.json";
import enEditor from "./en/editor.json";
import enErrors from "./en/errors.json";
import enFlows from "./en/flows.json";
import enInspector from "./en/inspector.json";
import enLayout from "./en/layout.json";
import enPools from "./en/pools.json";
import enProjects from "./en/projects.json";
import enRecorder from "./en/recorder.json";
import enResults from "./en/results.json";
import enRuns from "./en/runs.json";
import enSettings from "./en/settings.json";
import enSteps from "./en/steps.json";
import enTests from "./en/tests.json";
import thCommon from "./th/common.json";
import thDashboard from "./th/dashboard.json";
import thEditor from "./th/editor.json";
import thErrors from "./th/errors.json";
import thFlows from "./th/flows.json";
import thInspector from "./th/inspector.json";
import thLayout from "./th/layout.json";
import thPools from "./th/pools.json";
import thProjects from "./th/projects.json";
import thRecorder from "./th/recorder.json";
import thResults from "./th/results.json";
import thRuns from "./th/runs.json";
import thSettings from "./th/settings.json";
import thSteps from "./th/steps.json";
import thTests from "./th/tests.json";

const th = {
  common: thCommon,
  dashboard: thDashboard,
  editor: thEditor,
  errors: thErrors,
  inspector: thInspector,
  flows: thFlows,
  layout: thLayout,
  pools: thPools,
  projects: thProjects,
  recorder: thRecorder,
  report: reportTexts.th,
  results: thResults,
  runs: thRuns,
  settings: thSettings,
  steps: thSteps,
  tests: thTests,
};

const en = {
  common: enCommon,
  dashboard: enDashboard,
  editor: enEditor,
  errors: enErrors,
  inspector: enInspector,
  flows: enFlows,
  layout: enLayout,
  pools: enPools,
  projects: enProjects,
  recorder: enRecorder,
  report: reportTexts.en,
  results: enResults,
  runs: enRuns,
  settings: enSettings,
  steps: enSteps,
  tests: enTests,
};

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: typeof th;
  }
}

export const languageNames: Readonly<Record<Language, string>> = {
  th: "ไทย",
  en: "English",
};

export function languageOf(tags: readonly string[]): Language {
  const known = tags
    .map((tag) => tag.toLowerCase().split("-")[0])
    .find((tag) => languages.some((language) => language === tag));
  return (known as Language | undefined) ?? "en";
}

export async function startI18n(language: Language): Promise<void> {
  i18next.on("languageChanged", (current) => {
    document.documentElement.lang = current;
  });
  await i18next.use(initReactI18next).init({
    lng: language,
    fallbackLng: false,
    supportedLngs: languages,
    ns: Object.keys(th),
    defaultNS: "common",
    resources: { th, en },
    interpolation: { escapeValue: false },
  });
}

export { i18next };
