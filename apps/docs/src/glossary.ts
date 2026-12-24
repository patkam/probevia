import type { Language } from "@probevia/ui";
import en from "./messages/en/glossary.json";
import th from "./messages/th/glossary.json";

export interface Term {
  id: string;
  name: string;
  words: readonly string[];
  meaning: string;
}

type Catalog = Record<string, Omit<Term, "id">>;

const catalogs: Record<Language, Catalog> = { th, en };

export const termsOf = (language: Language): Term[] =>
  Object.entries(catalogs[language]).map(([id, term]) => ({ id, ...term }));
