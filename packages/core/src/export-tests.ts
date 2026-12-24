import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Step } from "@probevia/schema";
import { ZipFile } from "yazl";
import { configFileName } from "./config.js";
import { displayPath, ProbeviaError } from "./diagnostics.js";
import { isTypeScriptTest } from "./discover.js";
import { readConfig } from "./edit-config.js";
import { insideTests } from "./edit-test.js";
import { readEnvFiles } from "./env-files.js";
import { safeFileName } from "./file-names.js";
import { readBytes } from "./replace-file.js";
import { looksSecret } from "./secrets.js";
import {
  collectPackage,
  needsOf,
  type PackageNeeds,
  type PackedFile,
  type PackedItem,
  type ReadPacked,
  stepsOfTest,
  type TestPackage,
} from "./test-package.js";
import { testSuffix } from "./write-test.js";

export interface VisibleSecret {
  file: string;
  name: string;
}

export interface TestExport {
  name: string;
  files: PackedFile[];
  missing: string[];
  needs: PackageNeeds;
  secrets: VisibleSecret[];
}

const shortestKnownSecret = 4;

export const readFrom =
  (root: string): ReadPacked =>
  (path) =>
    readBytes(join(root, path)).catch((error: NodeJS.ErrnoException) => {
      if (["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code ?? "")) {
        return undefined;
      }
      throw error;
    });

async function collect(
  root: string,
  paths: readonly string[],
): Promise<TestPackage> {
  const files = paths.map((path) => insideTests(root, path));
  const code = files.filter(isTypeScriptTest);
  if (code.length > 0) {
    throw new ProbeviaError(
      code.map((file) => ({
        file,
        message:
          "export test ที่เขียนเป็น TypeScript ในแอปไม่ได้ ให้คัดลอกไฟล์พร้อมไฟล์ที่ import เอง",
      })),
    );
  }
  const roots = files.map((file) => displayPath(file, root));
  const collected = await collectPackage(roots, readFrom(root));
  if (collected.problems.length > 0) {
    throw new ProbeviaError(collected.problems);
  }
  const absent = roots.filter((path) => !collected.items.has(path));
  if (absent.length > 0) {
    throw new ProbeviaError(
      absent.map((path) => ({ message: `ไม่พบไฟล์ ${path}` })),
    );
  }
  return collected;
}

const hasPlainText = (value: unknown) =>
  value !== null && value !== "" && !/^\s*$|\$\{/.test(String(value));

const plainNames = (values: Readonly<Record<string, unknown>> = {}) =>
  Object.entries(values)
    .filter(([name, value]) => looksSecret(name) && hasPlainText(value))
    .map(([name]) => name);

function typedSecrets(steps: readonly Step[]): string[] {
  return steps.flatMap((step) => {
    if ("use" in step) return plainNames(step.with);
    if (!("type" in step) || !hasPlainText(step.type.text)) return [];
    const { fallback: _fallback, ...into } = step.type.into;
    const name = Object.values(into).find(
      (value) => typeof value === "string" && looksSecret(value),
    );
    return name === undefined ? [] : [String(name)];
  });
}

function secretsIn(item: PackedItem): string[] {
  if (item.kind === "flow") {
    return [...plainNames(item.flow.params), ...typedSecrets(item.flow.steps)];
  }
  if (item.kind !== "test") return [];
  return [
    ...plainNames(item.test.variables),
    ...typedSecrets(stepsOfTest(item.test)),
  ];
}

function secretColumns(item: PackedItem): VisibleSecret[] {
  if (item.kind !== "test" || !item.table) return [];
  const { file, columns, rows } = item.table;
  return columns
    .filter(
      (name) =>
        looksSecret(name) &&
        rows.some(({ values }) => hasPlainText(values[name])),
    )
    .map((name) => ({ file, name }));
}

async function knownSecrets(root: string): Promise<[string, string][]> {
  const { environments = {} } = await readConfig(join(root, configFileName));
  const files = await Promise.all(
    [undefined, ...Object.keys(environments)].map((environment) =>
      readEnvFiles(root, environment),
    ),
  );
  return files
    .flatMap(({ shared, own }) => Object.entries({ ...shared, ...own }))
    .filter(
      ([name, value]) =>
        looksSecret(name) && value.length >= shortestKnownSecret,
    );
}

function visibleSecrets(
  { items }: TestPackage,
  known: readonly [string, string][],
): VisibleSecret[] {
  const found = [...items.values()].flatMap((item) => {
    const isText = item.kind !== "file" && item.kind !== "picture";
    const text = isText ? item.bytes.toString("utf8") : "";
    const names = [
      ...secretsIn(item),
      ...known.flatMap(([name, value]) => (text.includes(value) ? name : [])),
    ];
    return [
      ...names.map((name) => ({ file: item.path, name })),
      ...secretColumns(item),
    ];
  });
  return [
    ...new Map(
      found.map((secret) => [`${secret.file}:${secret.name}`, secret]),
    ).values(),
  ];
}

export async function planExport(
  root: string,
  paths: readonly string[],
): Promise<TestExport> {
  const collected = await collect(root, paths);
  const { items, missing } = collected;
  const [first = ""] = paths;
  const own = basename(first, testSuffix);
  const { name } = await readConfig(join(root, configFileName));
  const fileName =
    items.size === 1
      ? `${own}${testSuffix}`
      : paths.length === 1
        ? `${own}.zip`
        : `${safeFileName(name)}-tests.zip`;
  return {
    name: fileName,
    files: [...items.values()].map(({ path, kind }) => ({ path, kind })),
    missing,
    needs: needsOf(collected),
    secrets: visibleSecrets(collected, await knownSecrets(root)),
  };
}

async function zipped(items: Iterable<PackedItem>): Promise<Buffer> {
  const zip = new ZipFile();
  for (const { path, bytes } of items) zip.addBuffer(bytes, path);
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

export async function exportTests(
  root: string,
  paths: readonly string[],
  to: string,
): Promise<void> {
  const { items } = await collect(root, paths);
  const [only] = items.values();
  await writeFile(
    to,
    items.size === 1 && only ? only.bytes : await zipped(items.values()),
  );
}
