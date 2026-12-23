import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ProbeviaError } from "./diagnostics.js";
import { isTypeScriptTest } from "./discover.js";
import { safeFileName } from "./run-folder.js";
import { parseTest } from "./test-loader.js";
import { testsFolder } from "./write-test.js";
import { setYamlList } from "./yaml-edit.js";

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

export async function setTestTags(
  root: string,
  path: string,
  tags: readonly string[],
): Promise<void> {
  const file = insideTests(root, path);
  if (isTypeScriptTest(file)) {
    throw new ProbeviaError({
      file,
      message: "แก้ tag ของ test ที่เขียนเป็น TypeScript ได้ในไฟล์เท่านั้น",
    });
  }
  const text = await readFile(file, "utf8");
  parseTest(file, text);
  const unique = [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
  const updated = setYamlList(text, "tags", "name", unique);
  parseTest(file, updated);
  await writeFile(file, updated);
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
