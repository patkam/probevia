import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { type Step, stepNameOf, type TestFile } from "@probevia/schema";
import { isAlias, isMap, isSeq, parseDocument, stringify, visit } from "yaml";
import { ProbeviaError } from "./diagnostics.js";
import { isTypeScriptTest } from "./discover.js";
import { insideTests } from "./edit-test.js";
import { replaceFile } from "./replace-file.js";
import { parseTest, type StepField, stepFields } from "./test-loader.js";
import { stringifyStep } from "./write-step.js";
import {
  deleteYamlValue,
  rangeOf,
  setYamlValue,
  type YamlPath,
} from "./yaml-edit.js";

export interface EditedStep {
  step: Step;
  from?: number;
}

export type EditedSteps = Readonly<Record<StepField, readonly EditedStep[]>>;

interface StepBlock {
  start: number;
  end: number;
  indent: string;
  chunks: string[];
}

interface Change {
  path: YamlPath;
  value?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function changesBetween(
  former: unknown,
  next: unknown,
  path: YamlPath,
): Change[] {
  if (isDeepStrictEqual(former, next)) return [];
  if (!isRecord(former) || !isRecord(next)) return [{ path, value: next }];
  const kept = Object.keys(former).filter((key) => Object.hasOwn(next, key));
  if (kept.length === 0) return [{ path, value: next }];
  return [
    ...Object.keys(former)
      .filter((key) => !Object.hasOwn(next, key))
      .map((key) => ({ path: [...path, key] })),
    ...Object.entries(next).flatMap(([key, value]) =>
      Object.hasOwn(former, key)
        ? changesBetween(former[key], value, [...path, key])
        : [{ path: [...path, key], value }],
    ),
  ];
}

function lineStart(text: string, offset: number): number {
  return text.lastIndexOf("\n", offset - 1) + 1;
}

function nextLine(text: string, offset: number): number {
  if (text[offset - 1] === "\n") return offset;
  const end = text.indexOf("\n", offset);
  return end === -1 ? text.length : end + 1;
}

function findBlock(text: string, field: StepField): StepBlock | undefined {
  const document = parseDocument(text, { keepSourceTokens: true });
  const list = document.get(field, true);
  if (!isSeq(list) || list.flow || list.srcToken?.type !== "block-seq") {
    return undefined;
  }
  const dashes = list.srcToken.items.flatMap(({ start }) => {
    const dash = start.find(({ type }) => type === "seq-item-ind");
    return dash ? [dash.offset] : [];
  });
  const [first] = dashes;
  if (first === undefined) return undefined;
  const key = isMap(document.contents)
    ? document.contents.items.find((pair) => String(pair.key) === field)?.key
    : undefined;
  const keyEnd = (key as { range?: number[] } | undefined)?.range?.[1] ?? 0;
  const ends = list.items.map((item) =>
    nextLine(text, (item as { range: number[] }).range[1] as number),
  );
  const starts = [nextLine(text, keyEnd), ...ends.slice(0, -1)];
  return {
    start: starts[0] as number,
    end: ends.at(-1) as number,
    indent: text.slice(lineStart(text, first), first),
    chunks: starts.map((start, index) => text.slice(start, ends[index])),
  };
}

function indented(text: string, indent: string): string {
  return text.replace(/^(?=[^\n])/gm, indent);
}

function hasAlias(text: string): boolean {
  let found = false;
  const document = parseDocument(text);
  visit(document, (_key, node) => {
    if (!isAlias(node)) return undefined;
    found = true;
    return visit.BREAK;
  });
  return found || document.errors.length > 0;
}

function changeOwnLine(
  chunk: string,
  { path: [, name], value }: Change,
): string | undefined {
  const step = parseDocument(chunk).get(0, true);
  if (!isMap(step) || step.flow || !step.range) return undefined;
  const [stepStart] = step.range;
  if (value !== undefined) {
    if (typeof value === "object") return undefined;
    const indent = " ".repeat(stepStart - lineStart(chunk, stepStart));
    const line = stringify({ [name as string]: value }, { lineWidth: 0 });
    return `${chunk.replace(/(?<!\n)$/, "\n")}${indented(line, indent)}`;
  }
  const range = rangeOf(step.items.find(({ key }) => String(key) === name));
  if (!range || range[0] === stepStart) return undefined;
  const [start, end] = range;
  return `${chunk.slice(0, lineStart(chunk, start))}${chunk.slice(nextLine(chunk, end))}`;
}

function applyChange(chunk: string, change: Change, indent: string): string {
  const { path, value } = change;
  const isNew = value === undefined || !parseDocument(chunk).hasIn(path);
  const direct =
    path.length === 2 && isNew ? changeOwnLine(chunk, change) : undefined;
  if (direct !== undefined) return direct;
  const edited =
    value === undefined
      ? deleteYamlValue(chunk, path)
      : setYamlValue(chunk, path, value);
  const [firstDash = ""] = /^[ \t]*(?=- )/m.exec(edited) ?? [];
  return firstDash === indent ? edited : indented(edited, indent);
}

function rewriteChunk(
  chunk: string,
  former: Step,
  next: Step,
  indent: string,
): string {
  if (hasAlias(chunk) || stepNameOf(former) !== stepNameOf(next)) {
    const above = chunk.slice(0, chunk.search(/^[ \t]*-(?=\s)/m));
    return `${above}${indented(stringifyStep(next), indent)}`;
  }
  return changesBetween(former, next, ["0"]).reduce(
    (text, change) => applyChange(text, change, indent),
    chunk,
  );
}

function matchSteps(
  former: readonly Step[],
  edited: readonly EditedStep[],
): EditedStep[] {
  const taken = new Set(edited.map(({ from }) => from));
  return edited.map((item) => {
    if (item.from !== undefined) return item;
    const from = former.findIndex(
      (step, index) => !taken.has(index) && isDeepStrictEqual(step, item.step),
    );
    if (from === -1) return item;
    taken.add(from);
    return { ...item, from };
  });
}

export function editStepList(
  text: string,
  former: readonly Step[],
  field: StepField,
  given: readonly EditedStep[],
): string {
  const edited = matchSteps(former, given);
  const unchanged =
    edited.length === former.length &&
    edited.every(
      ({ step, from }, index) =>
        from === index && isDeepStrictEqual(step, former[index]),
    );
  if (unchanged) return text;
  if (edited.length === 0) return deleteYamlValue(text, [field]);
  const block = findBlock(text, field);
  if (!block) {
    return setYamlValue(
      text,
      [field],
      edited.map(({ step }) => step),
    );
  }
  const chunks = edited.map(({ step, from }) => {
    const chunk = from === undefined ? undefined : block.chunks[from];
    const original = from === undefined ? undefined : former[from];
    const written =
      chunk === undefined || original === undefined
        ? indented(stringifyStep(step), block.indent)
        : rewriteChunk(chunk, original, step, block.indent);
    return written.endsWith("\n") ? written : `${written}\n`;
  });
  const written = `${text.slice(0, block.start)}${chunks.join("")}${text.slice(block.end)}`;
  return text.endsWith("\n") ? written : written.replace(/\n$/, "");
}

export function cannotEdit(file: string): ProbeviaError {
  return new ProbeviaError({
    file,
    message: "บันทึกไฟล์นี้จากแอปไม่ได้ ให้แก้ในไฟล์แทน",
  });
}

export function keepingLineEndings(
  text: string,
  edit: (plain: string) => string,
): string {
  const plain = text.replaceAll("\r\n", "\n");
  const written = edit(plain);
  if (written === plain) return text;
  return text.includes("\r\n") ? written.replaceAll("\n", "\r\n") : written;
}

export function readOr<Value>(read: () => Value): Value | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

const stepsOf = (test: TestFile, field: StepField) => test[field] ?? [];

const stepsGiven = (edited: EditedSteps, field: StepField) =>
  edited[field].map(({ step }) => step);

const hasSteps = (test: TestFile, edited: EditedSteps) =>
  stepFields.every((field) =>
    isDeepStrictEqual(stepsOf(test, field), stepsGiven(edited, field)),
  );

const withoutSteps = (test: TestFile) => {
  const {
    beforeEach: _before,
    steps: _steps,
    afterEach: _after,
    ...rest
  } = test;
  return rest;
};

export function editSteps(
  file: string,
  text: string,
  edited: EditedSteps,
): string {
  const { test } = parseTest(file, text);
  return keepingLineEndings(text, (plain) => {
    const written = stepFields.reduce(
      (current, field) =>
        editStepList(current, stepsOf(test, field), field, edited[field]),
      plain,
    );
    if (!hasSteps(parseTest(file, written).test, edited)) {
      throw cannotEdit(file);
    }
    return written;
  });
}

function canRestore(
  file: string,
  text: string,
  earlier: string,
  edited: EditedSteps,
): boolean {
  const { test } = parseTest(file, text);
  const former = readOr(() => parseTest(file, earlier).test);
  return (
    former !== undefined &&
    hasSteps(former, edited) &&
    isDeepStrictEqual(withoutSteps(former), withoutSteps(test))
  );
}

export function versionOf(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export class FileChangedError extends Error {}

export interface SavedFile {
  version: string;
  text: string;
}

export async function saveEdited(
  file: string,
  version: string,
  edit: (text: string) => string,
): Promise<SavedFile> {
  const text = await readFile(file, "utf8");
  if (versionOf(text) !== version) throw new FileChangedError(file);
  const written = edit(text);
  if (written !== text) await replaceFile(file, written);
  return { version: versionOf(written), text: written };
}

export async function saveSteps(
  root: string,
  path: string,
  version: string,
  edited: EditedSteps,
  earlier?: string,
): Promise<SavedFile> {
  const file = insideTests(root, path);
  if (isTypeScriptTest(file)) {
    throw new ProbeviaError({
      file,
      message: "test ที่เขียนเป็น TypeScript แก้ได้ในไฟล์เท่านั้น",
    });
  }
  return saveEdited(file, version, (text) =>
    earlier !== undefined && canRestore(file, text, earlier, edited)
      ? earlier
      : editSteps(file, text, edited),
  );
}
