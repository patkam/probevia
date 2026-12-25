import { looksSecret, maskText } from "./secrets.js";

export interface SentBody {
  text: string;
  value?: unknown;
}

const longestShown = 300;
const pathStep = /\[(\d+)\]|[^.[\]]+/g;

export function readBody(text: string, contentType = ""): SentBody {
  try {
    return { text, value: JSON.parse(text) };
  } catch {
    if (!contentType.includes("application/x-www-form-urlencoded")) {
      return { text };
    }
    const form = new URLSearchParams(text);
    return {
      text,
      value: Object.fromEntries(
        [...new Set(form.keys())].map((name) => {
          const values = form.getAll(name);
          return [name, values.length > 1 ? values : values[0]];
        }),
      ),
    };
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function valueAt(value: unknown, name: string): unknown {
  if (isObject(value) && Object.hasOwn(value, name)) return value[name];
  return [...name.matchAll(pathStep)].reduce<unknown>(
    (current, [key, index]) =>
      current !== null &&
      typeof current === "object" &&
      Object.hasOwn(current, index ?? key)
        ? (current as Record<string, unknown>)[index ?? key]
        : undefined,
    value,
  );
}

export function containsBody(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      expected.every((item, index) => containsBody(actual[index], item))
    );
  }
  if (isObject(expected)) {
    return (
      actual !== null &&
      typeof actual === "object" &&
      Object.entries(expected).every(([name, item]) =>
        containsBody(valueAt(actual, name), item),
      )
    );
  }
  return (
    actual !== undefined &&
    (actual === null || typeof actual !== "object") &&
    String(actual) === String(expected)
  );
}

export function containsQuery(
  url: string,
  expected: Readonly<Record<string, unknown>>,
): boolean {
  const sent = new URL(url, "http://localhost").searchParams;
  return Object.entries(expected).every(([name, value]) =>
    sent.getAll(name).includes(String(value)),
  );
}

function hideSecrets(value: unknown, name = ""): unknown {
  if (Array.isArray(value)) return value.map((item) => hideSecrets(item, name));
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, hideSecrets(item, key)]),
    );
  }
  return looksSecret(name) ? maskText : value;
}

export function showBody({ text, value }: SentBody): string {
  const shown = value === undefined ? text : JSON.stringify(hideSecrets(value));
  return shown.length > longestShown
    ? `${shown.slice(0, longestShown)}…`
    : shown;
}
