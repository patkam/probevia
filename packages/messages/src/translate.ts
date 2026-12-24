import { english } from "./english.js";

export const languages = ["th", "en"] as const;

export type Language = (typeof languages)[number];

export interface EngineMessage {
  text: string;
  key?: string;
  params?: string[];
}

interface Template {
  key: string;
  pattern: RegExp;
  priority: number;
}

const thai = /\p{Script=Thai}/u;
const outermost = "{0} (รอ {1} ms)";
const prefixed = /^(.+?: )(.+)$/u;
const slot = /\{(\d)\}/;
const special = /[.*+?^${}()|[\]\\/]/g;

function toTemplate(key: string): Template {
  const literals = key.split(/\{\d\}/);
  const body = literals
    .map((text) => text.replace(special, "\\$&"))
    .join("(.*?)");
  return {
    key,
    pattern: new RegExp(`^${body}$`, "su"),
    priority:
      key === outermost ? Number.POSITIVE_INFINITY : literals.join("").length,
  };
}

const templates = Object.keys(english)
  .filter((key) => slot.test(key))
  .map(toTemplate)
  .sort((left, right) => right.priority - left.priority);

export function toEngineMessage(text: string): EngineMessage {
  if (!thai.test(text)) return { text };
  if (Object.hasOwn(english, text)) return { text, key: text, params: [] };
  for (const { key, pattern } of templates) {
    const match = pattern.exec(text);
    if (match) return { text, key, params: match.slice(1) };
  }
  return { text };
}

export function textOf(
  { text, key, params = [] }: EngineMessage,
  language: Language,
): string {
  if (language === "th") return text;
  const template = key === undefined ? undefined : english[key];
  if (template === undefined) {
    const lines = text.split("\n");
    if (lines.length > 1) {
      return lines.map((line) => translate(line, language)).join("\n");
    }
    const [, prefix, rest] = prefixed.exec(text) ?? [];
    return prefix && rest ? `${prefix}${translate(rest, language)}` : text;
  }
  return template.replace(/\{(\d)\}/g, (_slot, index: string) =>
    translate(params[Number(index)] ?? "", language),
  );
}

export function translate(text: string, language: Language): string {
  return language === "th" ? text : textOf(toEngineMessage(text), language);
}

const noValue = "ไม่พบค่าของ env.{0} ตั้งใน .env หรือ environment variable ของเครื่อง";

export function missingEnvironmentValue({
  key,
  params,
}: EngineMessage): string | undefined {
  return key === noValue ? params?.[0] : undefined;
}
