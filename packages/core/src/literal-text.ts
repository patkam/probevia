import type { SimpleLocator } from "@probevia/schema";
import type { ProjectContext } from "./config.js";
import { maskText } from "./secrets.js";

const opening = "${";

export const passwordVariable = "${env.QA_PASSWORD}";

export function escapeText(text: string): string {
  return text.replaceAll(opening, () => `$${opening}`);
}

export function unescapeText(text: string): string {
  return text.replaceAll(`$${opening}`, () => opening);
}

export function writeText(
  text: string,
  { env, secrets }: Pick<ProjectContext, "env" | "secrets">,
): string {
  const escaped = escapeText(text);
  if (secrets.mask(escaped) === escaped) return escaped;
  return Object.entries(env)
    .filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && secrets.mask(entry[1]) === maskText,
    )
    .sort(([, left], [, right]) => right.length - left.length)
    .reduce(
      (written, [name, value]) =>
        written.replaceAll(escapeText(value), () => `\${env.${name}}`),
      escaped,
    );
}

export function escapeLocator(locator: SimpleLocator): SimpleLocator {
  const written = (value: unknown): unknown => {
    if (typeof value === "string") return escapeText(value);
    return Array.isArray(value) ? value.map(written) : value;
  };
  return Object.fromEntries(
    Object.entries(locator).map(([key, value]) => [key, written(value)]),
  ) as SimpleLocator;
}

export function writeLocators(
  found: readonly SimpleLocator[],
  { secrets }: Pick<ProjectContext, "secrets">,
): SimpleLocator[] {
  return found
    .filter((locator) => {
      const text = JSON.stringify(locator);
      return secrets.mask(text) === text;
    })
    .map(escapeLocator);
}

export function withFallback(
  [primary, ...others]: readonly [SimpleLocator, ...SimpleLocator[]],
  most: number,
): SimpleLocator & { fallback?: SimpleLocator[] } {
  const fallback = others.slice(0, most);
  return { ...primary, ...(fallback.length > 0 ? { fallback } : {}) };
}
