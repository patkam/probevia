import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Language } from "@probevia/ui";
import type { Reference } from "./build";
import english from "./english.json";

const translations: Record<string, string> = english;

const file = join(process.cwd(), "src/reference/reference.json");

export function readReference(): Reference {
  return JSON.parse(readFileSync(file, "utf8")) as Reference;
}

export function describeIn(language: Language, text: string): string {
  return language === "th" ? text : (translations[text] ?? text);
}
