import { mkdir, readFile, rename, stat } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ProbeviaError } from "./diagnostics.js";
import { isTypeScriptTest } from "./discover.js";
import { replaceFile } from "./replace-file.js";
import { safeFileName } from "./run-folder.js";
import { parseTest } from "./test-loader.js";
import { testsFolder } from "./write-test.js";
import { deleteYamlLine, setYamlList } from "./yaml-edit.js";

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

async function editYamlTest(
  root: string,
  path: string,
  refusal: string,
  edit: (text: string) => string,
): Promise<void> {
  const file = insideTests(root, path);
  if (isTypeScriptTest(file)) {
    throw new ProbeviaError({ file, message: refusal });
  }
  const text = await readFile(file, "utf8");
  parseTest(file, text);
  const updated = edit(text);
  parseTest(file, updated);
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
