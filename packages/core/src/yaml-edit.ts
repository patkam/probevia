import { isMap, isScalar, type Pair, parseDocument, stringify } from "yaml";

export type YamlPath = readonly string[];

const flowCharacters = /[,[\]{}]/;

function writeScalar(value: unknown): string | undefined {
  if (typeof value === "string" && flowCharacters.test(value)) {
    return JSON.stringify(value);
  }
  const text = stringify(value, { lineWidth: 0 }).trimEnd();
  return text.includes("\n") ? undefined : text;
}

function keepLineEndings(original: string, edited: string): string {
  return original.includes("\r\n") ? edited.replace(/\r?\n/g, "\r\n") : edited;
}

export function setYamlValue(
  text: string,
  path: YamlPath,
  value: unknown,
): string {
  const document = parseDocument(text);
  const current = document.getIn(path, true);
  if (isScalar(current) && current.range && typeof value !== "object") {
    const written = writeScalar(value);
    if (written !== undefined) {
      const [start, end] = current.range;
      const tail = /\r?\n$/.exec(text.slice(start, end))?.[0] ?? "";
      return `${text.slice(0, start)}${written}${tail}${text.slice(end)}`;
    }
  }
  document.setIn(path, document.createNode(value));
  return keepLineEndings(text, document.toString({ lineWidth: 0 }));
}

export function deleteYamlValue(
  text: string,
  path: YamlPath,
  isKept: (group: YamlPath) => boolean = () => false,
): string {
  const document = parseDocument(text);
  if (!document.hasIn(path)) return text;
  let removed = path;
  document.deleteIn(removed);
  while (removed.length > 1) {
    removed = removed.slice(0, -1);
    const parent = document.getIn(removed, true);
    if (isKept(removed)) break;
    if (!isMap(parent) || parent.items.length > 0) break;
    document.deleteIn(removed);
  }
  return keepLineEndings(text, document.toString({ lineWidth: 0 }));
}

export function rangeOf(pair: Pair | undefined): [number, number] | undefined {
  const [start] = (pair?.key as { range?: number[] } | undefined)?.range ?? [];
  const [, end] = (pair?.value as { range?: number[] } | null)?.range ?? [];
  return start === undefined || end === undefined ? undefined : [start, end];
}

export function deleteYamlLine(text: string, key: string): string {
  const { contents } = parseDocument(text);
  const pairs = isMap(contents) ? contents.items : [];
  const range = rangeOf(
    pairs.find((pair) => isScalar(pair.key) && pair.key.value === key),
  );
  if (!range) return text;
  const start = text.lastIndexOf("\n", range[0]) + 1;
  const last = text[range[1] - 1] === "\n" ? range[1] - 1 : range[1];
  const end = text.indexOf("\n", last);
  return `${text.slice(0, start)}${end === -1 ? "" : text.slice(end + 1)}`;
}

export function insertYamlAfter(
  text: string,
  key: string,
  added: string,
): string {
  const { contents } = parseDocument(text);
  const pairs = isMap(contents) ? contents.items : [];
  const pair = pairs.find((item) => String(item.key) === key);
  const [, end = 0] = rangeOf(pair) ?? [];
  const nextLine = text[end - 1] === "\n" ? end : text.indexOf("\n", end) + 1;
  return nextLine === 0
    ? `${text}\n${added}`
    : `${text.slice(0, nextLine)}${added}${text.slice(nextLine)}`;
}

export function setYamlList(
  text: string,
  key: string,
  after: string,
  items: readonly string[],
): string {
  const { contents } = parseDocument(text);
  const pairs = isMap(contents) ? contents.items : [];
  const find = (name: string) =>
    pairs.find((pair) => isScalar(pair.key) && pair.key.value === name);
  const line = `${key}: [${items.map(writeScalar).join(", ")}]`;
  const current = rangeOf(find(key));
  if (!current) {
    if (items.length === 0) return text;
    const [, end = 0] = rangeOf(find(after)) ?? [];
    const lineEnd = text.indexOf("\n", end);
    return lineEnd === -1
      ? `${text}\n${line}\n`
      : keepLineEndings(
          text,
          `${text.slice(0, lineEnd + 1)}${line}\n${text.slice(lineEnd + 1)}`,
        );
  }
  if (items.length === 0) return deleteYamlValue(text, [key]);
  const [start, end] = current;
  const tail = /\r?\n$/.exec(text.slice(start, end))?.[0] ?? "";
  return `${text.slice(0, start)}${line}${tail}${text.slice(end)}`;
}
