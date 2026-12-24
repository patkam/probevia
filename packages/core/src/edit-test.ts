import { mkdir, rename, rm, stat } from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import type { DataSource } from "@probevia/schema";
import { stringify } from "yaml";
import { ProbeviaError } from "./diagnostics.js";
import { isTestFile, isTypeScriptTest } from "./discover.js";
import { safeFileName } from "./file-names.js";
import { readText, replaceFile } from "./replace-file.js";
import { parseTest } from "./test-loader.js";
import { testSuffix, testsFolder, writeNewFile } from "./write-test.js";
import {
  deleteYamlLine,
  insertYamlAfter,
  setYamlList,
  setYamlValue,
} from "./yaml-edit.js";

export function insideTests(root: string, path: string): string {
  const folder = join(root, testsFolder);
  const file = resolve(root, path);
  const inside = relative(folder, file);
  if (inside.startsWith("..") || isAbsolute(inside)) {
    throw new ProbeviaError({ message: `"${path}" อยู่นอกโฟลเดอร์ tests/` });
  }
  return file;
}

export function suiteOf(root: string, file: string): string {
  const parts = relative(join(root, testsFolder), file).split(sep);
  return parts.slice(0, -1).join("/");
}

interface EditedTest {
  file: string;
  text: string;
  updated: string;
}

async function editedYamlTest(
  root: string,
  path: string,
  refusal: string,
  edit: (text: string) => string,
): Promise<EditedTest> {
  const file = insideTests(root, path);
  if (isTypeScriptTest(file)) {
    throw new ProbeviaError({ file, message: refusal });
  }
  const text = await readText(file);
  parseTest(file, text);
  const updated = edit(text);
  parseTest(file, updated);
  return { file, text, updated };
}

async function editYamlTest(
  ...edit: Parameters<typeof editedYamlTest>
): Promise<void> {
  const { file, text, updated } = await editedYamlTest(...edit);
  if (updated !== text) await replaceFile(file, updated);
}

export async function markReviewed(root: string, path: string): Promise<void> {
  await editYamlTest(
    root,
    path,
    "test ที่เขียนเป็น TypeScript แก้ได้ในไฟล์เท่านั้น",
    (text) => deleteYamlLine(text, "needsReview"),
  );
}

export async function renameTest(
  root: string,
  path: string,
  name: string,
): Promise<void> {
  await editYamlTest(
    root,
    path,
    "แก้ชื่อของ test ที่เขียนเป็น TypeScript ได้ในไฟล์เท่านั้น",
    (text) => setYamlValue(text, ["name"], name.trim()),
  );
}

export async function duplicateTest(
  root: string,
  path: string,
  name: string,
): Promise<string> {
  const { file, updated } = await editedYamlTest(
    root,
    path,
    "ทำสำเนา test ที่เขียนเป็น TypeScript ในแอปไม่ได้ ให้คัดลอกไฟล์แล้วแก้ชื่อในไฟล์",
    (text) => setYamlValue(text, ["name"], name.trim()),
  );
  return writeNewFile(dirname(file), name, testSuffix, updated);
}

export async function deleteTest(root: string, path: string): Promise<void> {
  const file = insideTests(root, path);
  if (!isTestFile(file)) {
    throw new ProbeviaError({ message: `"${path}" ไม่ใช่ test file` });
  }
  await rm(file);
}

export async function setTestTags(
  root: string,
  path: string,
  tags: readonly string[],
): Promise<void> {
  const unique = [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
  await editYamlTest(
    root,
    path,
    "แก้ tag ของ test ที่เขียนเป็น TypeScript ได้ในไฟล์เท่านั้น",
    (text) => setYamlList(text, "tags", "name", unique),
  );
}

const beforeData = [
  "name",
  "createdBy",
  "needsReview",
  "tags",
  "target",
  "env",
  "browsers",
  "variables",
] as const;

export async function setTestData(
  root: string,
  path: string,
  data: DataSource | undefined,
): Promise<void> {
  await editYamlTest(
    root,
    path,
    "test ที่เขียนเป็น TypeScript แก้ได้ในไฟล์เท่านั้น",
    (text) => {
      const without = deleteYamlLine(text, "data");
      if (!data) return without;
      const { test } = parseTest(path, without);
      const after = beforeData.findLast((key) => test[key] !== undefined);
      const value = data.sheet === undefined ? data.file : data;
      const written = stringify({ data: value }, { lineWidth: 0 });
      const added = text.includes("\r\n")
        ? written.replaceAll("\n", "\r\n")
        : written;
      return insertYamlAfter(without, after ?? "name", added);
    },
  );
}

export async function moveTest(
  root: string,
  path: string,
  suite: string,
): Promise<string> {
  const file = insideTests(root, path);
  const names = suite
    .split("/")
    .map((name) => name.trim())
    .filter(Boolean)
    .map(safeFileName);
  const folder = join(root, testsFolder, ...names);
  const target = join(folder, basename(file));
  if (target === file) return file;
  const taken = await stat(target).then(
    () => true,
    () => false,
  );
  if (taken) {
    throw new ProbeviaError({
      message: `มีไฟล์ ${basename(file)} อยู่ในชุด "${names.join("/")}" แล้ว`,
    });
  }
  await mkdir(folder, { recursive: true });
  await rename(file, target);
  return target;
}
