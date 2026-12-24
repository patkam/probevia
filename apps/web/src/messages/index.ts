import type { Language } from "@probevia/ui";
import en from "./en/site.json";
import th from "./th/site.json";

const catalogs = { th, en };

export type Messages = typeof th;

export const messagesOf = (language: Language): Messages => catalogs[language];
