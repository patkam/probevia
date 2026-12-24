import { mkdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, posix } from "node:path";
import { Readable } from "node:stream";
import { isDeepStrictEqual } from "node:util";
import type { JSZipObject } from "jszip";
import { configFileName } from "./config.js";
import { type Diagnostic, displayPath, ProbeviaError } from "./diagnostics.js";
import { discoverTests, isYamlTest } from "./discover.js";
import { readConfig } from "./edit-config.js";
import { FileChangedError } from "./edit-steps.js";
import { readEnvFiles } from "./env-files.js";
import { readFrom } from "./export-tests.js";
import { safeFileName } from "./file-names.js";
import { flowSuffix, flowsFolder } from "./flows.js";
import { loadPools } from "./pool-files.js";
import { readBytes, readText, replaceFile } from "./replace-file.js";
import { parseTest, stepFields } from "./test-loader.js";
import {
  collectPackage,
  kindOfPacked,
  needsOf,
  type PackageNeeds,
  type PackedItem,
  type PackedKind,
  plainPath,
  reachedFrom,
  stepsOfTest,
  type TestPackage,
  versionOfFiles,
} from "./test-package.js";
import type { EnvironmentVariables } from "./variables.js";
import { testSuffix, testsFolder } from "./write-test.js";
import { setYamlValue, type YamlPath } from "./yaml-edit.js";

export type ImportState = "new" | "same" | "taken";

export type ImportChoice = "skip" | "keep" | "replace";

export interface ImportItem {
  path: string;
  kind: PackedKind;
  state: ImportState;
  name?: string;
  takenBy?: string;
  commands: string[];
}

export interface TestImport {
  version: string;
  items: ImportItem[];
  problems: Diagnostic[];
  missing: string[];
  ignored: string[];
  needs: PackageNeeds;
}

interface Opened {
  collected: TestPackage;
  items: ImportItem[];
  ignored: string[];
  version: string;
}

const mostFiles = 2000;
const megabyte = 1024 * 1024;
const mostMegabytes = 200;
const leftByComputer =
  /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;
const packageFolders = [testsFolder, flowsFolder];

const tooLarge = (file: string) =>
  new ProbeviaError({
    file,
    message: `ไฟล์นี้ใหญ่เกินไป import ได้ไม่เกิน ${mostFiles} ไฟล์ และรวมกันไม่เกิน ${mostMegabytes} MB`,
  });

async function unpack(
  file: string,
  entry: JSZipObject,
  left: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of new Readable().wrap(entry.nodeStream())) {
    size += chunk.length;
    if (size > left) throw tooLarge(file);
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function withoutOuterFolder(files: Map<string, Buffer>): Map<string, Buffer> {
  const tops = new Set([...files.keys()].map((path) => path.split("/")[0]));
  const [top = ""] = tops;
  const isWrapped =
    tops.size === 1 &&
    !packageFolders.includes(top) &&
    [...files.keys()].every((path) => path.includes("/"));
  return isWrapped
    ? new Map(
        [...files].map(([path, bytes]) => [path.slice(top.length + 1), bytes]),
      )
    : files;
}

async function readZip(
  file: string,
  bytes: Buffer,
): Promise<Map<string, Buffer>> {
  const { default: Zip } = await import("jszip");
  const archive = await Zip.loadAsync(bytes).catch(() => {
    throw new ProbeviaError({ file, message: "เปิดไฟล์ .zip นี้ไม่ได้ ไฟล์อาจเสีย" });
  });
  const entries = Object.values(archive.files).filter(
    ({ dir, name }) => !dir && !leftByComputer.test(name),
  );
  if (entries.length > mostFiles) throw tooLarge(file);
  const files = new Map<string, Buffer>();
  let left = mostMegabytes * megabyte;
  for (const entry of entries) {
    const content = await unpack(file, entry, left).catch((error) => {
      if (error instanceof ProbeviaError) throw error;
      throw new ProbeviaError({
        file,
        message: "เปิดไฟล์ .zip นี้ไม่ได้ ไฟล์อาจเสีย",
      });
    });
    left -= content.length;
    const name = entry.unsafeOriginalName ?? entry.name;
    files.set(name.replaceAll("\\", "/"), content);
  }
  return withoutOuterFolder(files);
}

function placeOfYaml(file: string): string {
  const name = basename(file);
  if (name.endsWith(flowSuffix)) return `${flowsFolder}/${name}`;
  const title = name
    .replace(/\.ya?ml$/i, "")
    .replace(/\.probe(?=$|[ (_-])/i, "")
    .replace(/^\.+/, "");
  return `${testsFolder}/${safeFileName(title)}${testSuffix}`;
}

function withNumber(path: string, number: number): string {
  if (number === 1) return path;
  const name = posix.basename(path);
  const suffix =
    [testSuffix, flowSuffix].find((known) => name.endsWith(known)) ??
    extname(name);
  const stem = path.slice(0, path.length - suffix.length);
  return `${stem}-${number}${suffix}`;
}

function firstFree(path: string, isTaken: (path: string) => boolean): string {
  for (let number = 1; ; number += 1) {
    const candidate = withNumber(path, number);
    if (!isTaken(candidate)) return candidate;
  }
}

async function readSource(file: string): Promise<Map<string, Buffer>> {
  const found = await stat(file).catch(() => undefined);
  if (!found) throw new ProbeviaError({ message: `ไม่พบไฟล์ ${file}` });
  const extension = extname(file).toLowerCase();
  if (!found.isFile() || ![".zip", ".yaml", ".yml"].includes(extension)) {
    throw new ProbeviaError({
      file,
      message: "import ได้เฉพาะไฟล์ .yaml, .yml และ .zip",
    });
  }
  if (found.size > mostMegabytes * megabyte) throw tooLarge(file);
  const bytes = await readBytes(file);
  return extension === ".zip"
    ? readZip(file, bytes)
    : new Map([[placeOfYaml(file), bytes]]);
}

async function readSources(
  sources: readonly string[],
): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  for (const source of sources) {
    for (const [path, bytes] of await readSource(source)) {
      files.set(
        firstFree(path, (candidate) => files.has(candidate)),
        bytes,
      );
    }
  }
  return files;
}

async function namesOfTests(root: string): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const file of await discoverTests(root, root, undefined)) {
    if (!isYamlTest(file)) continue;
    try {
      const { test } = parseTest(file, await readText(file));
      if (!names.has(test.name)) names.set(test.name, displayPath(file, root));
    } catch (error) {
      if (!(error instanceof ProbeviaError)) throw error;
    }
  }
  return names;
}

const nameOf = (item: PackedItem) =>
  item.kind === "test"
    ? item.test.name
    : item.kind === "flow"
      ? item.flow.name
      : undefined;

function commandsOf(item: PackedItem): string[] {
  const steps =
    item.kind === "test"
      ? stepsOfTest(item.test)
      : item.kind === "flow"
        ? item.flow.steps
        : [];
  return steps.flatMap((step) => ("shell" in step ? [step.shell.run] : []));
}

async function open(root: string, sources: readonly string[]): Promise<Opened> {
  const files = await readSources(sources);
  const kinds = new Map(
    [...files.keys()].map((path) => [path, kindOfPacked(path)] as const),
  );
  const pathsOf = (kind: PackedKind) =>
    [...files.keys()].filter((path) => kinds.get(path) === kind).sort();
  const collected = await collectPackage(
    [...pathsOf("test"), ...pathsOf("flow")],
    async (path) => files.get(path),
  );
  const broken = new Set(collected.problems.map(({ file }) => file));
  const ignored = [...files.keys()]
    .filter((path) => !collected.items.has(path) && !broken.has(path))
    .sort();
  if (collected.items.size === 0 && broken.size === 0) {
    throw new ProbeviaError({
      message: "ไม่มี test ที่ import ได้ในไฟล์ที่เลือก",
    });
  }
  const inProject = readFrom(root);
  const existing = new Map<string, Buffer>();
  for (const path of collected.items.keys()) {
    const bytes = await inProject(path);
    if (bytes) existing.set(path, bytes);
  }
  const isEqual = (path: string) => {
    const item = collected.items.get(path);
    return !item || (existing.get(path)?.equals(item.bytes) ?? false);
  };
  const names = await namesOfTests(root);
  const spokenFor = new Set(existing.keys());
  const items = [...collected.items.values()].map((item): ImportItem => {
    const name = nameOf(item);
    const own = {
      path: item.path,
      kind: item.kind,
      ...(name === undefined ? {} : { name }),
      commands: commandsOf(item),
    };
    if (existing.has(item.path)) {
      const isSame = [...reachedFrom(collected, [item.path])].every(isEqual);
      return isSame
        ? { ...own, state: "same" }
        : { ...own, state: "taken", takenBy: item.path };
    }
    const named = item.kind === "test" ? names.get(item.test.name) : undefined;
    const takenBy =
      named === undefined || spokenFor.has(named) ? undefined : named;
    if (takenBy !== undefined) spokenFor.add(takenBy);
    return takenBy === undefined
      ? { ...own, state: "new" }
      : { ...own, state: "taken", takenBy };
  });
  const order: PackedKind[] = ["test", "flow", "data", "file", "picture"];
  items.sort(
    (one, other) => order.indexOf(one.kind) - order.indexOf(other.kind),
  );
  const version = versionOfFiles([
    ...files,
    ...[...existing].map(([path, bytes]): [string, Buffer] => [
      `project/${path}`,
      bytes,
    ]),
  ]);
  return { collected, items, ignored, version };
}

async function needsInProject(
  root: string,
  needs: PackageNeeds,
  processEnv: EnvironmentVariables,
): Promise<PackageNeeds> {
  const config = await readConfig(join(root, configFileName));
  const environments = config.environments ?? {};
  const names = Object.keys(environments);
  const variables = new Set(
    Object.values(environments).flatMap((settings) =>
      Object.keys(settings.variables ?? {}),
    ),
  );
  const chosen = names.length > 0 ? names : [undefined];
  const envFiles = await Promise.all(
    chosen.map((name) => readEnvFiles(root, name)),
  );
  const pools = new Set(
    chosen.flatMap((name) => [...loadPools(root, name).keys()]),
  );
  const hasSecret = (name: string) =>
    Boolean(processEnv[name]) ||
    envFiles.some(({ shared, own }) => Boolean(own[name] ?? shared[name]));
  return {
    environments: needs.environments.filter((name) => !names.includes(name)),
    targets: needs.targets.filter(
      (name) => !Object.hasOwn(config.targets ?? {}, name),
    ),
    variables: needs.variables.filter((name) => !variables.has(name)),
    secrets: needs.secrets.filter((name) => !hasSecret(name)),
    pools: needs.pools.filter((name) => !pools.has(name)),
  };
}

async function missingInProject(
  root: string,
  missing: readonly string[],
): Promise<string[]> {
  const found = await Promise.all(
    missing.map((path) =>
      stat(join(root, path)).then(
        () => true,
        () => false,
      ),
    ),
  );
  return missing.filter((_path, index) => !found[index]);
}

export async function planImport(
  root: string,
  sources: readonly string[],
  processEnv: EnvironmentVariables = {},
): Promise<TestImport> {
  const { collected, items, ignored, version } = await open(root, sources);
  return {
    version,
    items,
    problems: collected.problems,
    missing: await missingInProject(root, collected.missing),
    ignored,
    needs: await needsInProject(root, needsOf(collected), processEnv),
  };
}

interface Change {
  path: YamlPath;
  value: string;
}

function changesFor(
  item: PackedItem,
  places: ReadonlyMap<string, string>,
): Change[] {
  const movedTo = (path: string) => {
    const place = places.get(path);
    return place === path ? undefined : place;
  };
  const lists =
    item.kind === "test"
      ? stepFields.map((field) => [field, item.test[field] ?? []] as const)
      : item.kind === "flow"
        ? [["steps", item.flow.steps] as const]
        : [];
  const changes = lists.flatMap(([field, steps]) =>
    steps.flatMap((step, index): Change[] => {
      const at = [field, String(index)];
      if ("use" in step) {
        const place = movedTo(`${flowsFolder}/${step.use}${flowSuffix}`);
        const name = place?.slice(flowsFolder.length + 1, -flowSuffix.length);
        return name === undefined
          ? []
          : [{ path: [...at, "use"], value: name }];
      }
      if (!("upload" in step)) return [];
      const { files } = step.upload;
      const list = Array.isArray(files) ? files : [files];
      return list.flatMap((file, order) => {
        const value = movedTo(plainPath(file));
        const path = [...at, "upload", "files"];
        if (value === undefined) return [];
        return [
          {
            path: Array.isArray(files) ? [...path, String(order)] : path,
            value,
          },
        ];
      });
    }),
  );
  if (item.kind !== "test" || item.test.data === undefined) return changes;
  const { data } = item.test;
  const isPlain = typeof data === "string";
  const value = movedTo(plainPath(isPlain ? data : data.file));
  return value === undefined
    ? changes
    : [...changes, { path: isPlain ? ["data"] : ["data", "file"], value }];
}

function changed(
  value: unknown,
  [key, ...rest]: YamlPath,
  to: string,
): unknown {
  if (key === undefined) return to;
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      String(index) === key ? changed(item, rest, to) : item,
    );
  }
  const record = value as Record<string, unknown>;
  return { ...record, [key]: changed(record[key], rest, to) };
}

async function contentOf(
  item: PackedItem,
  places: ReadonlyMap<string, string>,
  name: string | undefined,
): Promise<Buffer> {
  const changes = changesFor(item, places);
  if (name !== undefined) changes.push({ path: ["name"], value: name });
  if (changes.length === 0) return item.bytes;
  const text = changes.reduce(
    (edited, { path, value }) => setYamlValue(edited, path, value),
    item.bytes.toString("utf8"),
  );
  const bytes = Buffer.from(text);
  const { items } = await collectPackage([item.path], async (path) =>
    path === item.path ? bytes : undefined,
  );
  const written = items.get(item.path);
  const contentIn = (read: PackedItem | undefined) =>
    read?.kind === "test"
      ? read.test
      : read?.kind === "flow"
        ? read.flow
        : undefined;
  const wanted = changes.reduce<unknown>(
    (content, { path, value }) => changed(content, path, value),
    contentIn(item),
  );
  if (!isDeepStrictEqual(contentIn(written), wanted)) {
    throw new ProbeviaError({
      file: item.path,
      message: "เก็บทั้งคู่ไม่ได้ เพราะเปลี่ยนชื่อในไฟล์นี้จากแอปไม่ได้ ให้เลือกข้ามหรือเขียนทับแทน",
    });
  }
  return bytes;
}

export async function importTests(
  root: string,
  sources: readonly string[],
  version: string,
  choices: Readonly<Record<string, ImportChoice>>,
): Promise<string[]> {
  const opened = await open(root, sources);
  if (opened.version !== version) throw new FileChangedError(root);
  const { collected, items } = opened;
  const choiceOf = ({ path, state }: ImportItem): ImportChoice | "use" =>
    state === "new"
      ? "keep"
      : state === "same"
        ? "use"
        : (choices[path] ?? "keep");
  const chosen = new Map(items.map((item) => [item.path, choiceOf(item)]));
  const isWritten = (path: string) =>
    chosen.get(path) === "keep" || chosen.get(path) === "replace";
  const called = new Set(
    [...collected.items.values()].flatMap(({ uses }) =>
      uses.map(({ path }) => path),
    ),
  );
  const roots = items.filter(
    ({ path, kind }) =>
      isWritten(path) &&
      (kind === "test" || !called.has(path) || choices[path] === "replace"),
  );
  const reached = reachedFrom(
    collected,
    roots.map(({ path }) => path),
    ({ path }) => isWritten(path),
  );
  const writing = items.filter(
    ({ path }) => reached.has(path) && isWritten(path),
  );

  const claimed = new Set(items.map(({ path }) => path.toLowerCase()));
  const places = new Map<string, string>();
  const inProject = readFrom(root);
  for (const { path, state, takenBy = path } of items) {
    if (chosen.get(path) !== "keep") {
      places.set(path, takenBy);
      continue;
    }
    if (state === "new") {
      places.set(path, path);
      continue;
    }
    let place = path;
    if (takenBy === path) {
      for (let number = 2; ; number += 1) {
        place = withNumber(path, number);
        if (claimed.has(place.toLowerCase())) continue;
        if (!(await inProject(place))) break;
      }
      claimed.add(place.toLowerCase());
    }
    places.set(path, place);
  }

  const names = new Set((await namesOfTests(root)).keys());
  const renamed = ({ path, kind, state, name = "" }: ImportItem) => {
    if (kind !== "test" || state !== "taken" || !names.has(name))
      return undefined;
    if (chosen.get(path) !== "keep") return undefined;
    for (let number = 2; ; number += 1) {
      const candidate = `${name} (${number})`;
      if (names.has(candidate)) continue;
      names.add(candidate);
      return candidate;
    }
  };
  const contents: { path: string; replaces: boolean; bytes: Buffer }[] = [];
  for (const item of writing) {
    const packed = collected.items.get(item.path) as PackedItem;
    contents.push({
      path: places.get(item.path) as string,
      replaces: chosen.get(item.path) === "replace",
      bytes: await contentOf(packed, places, renamed(item)),
    });
  }
  for (const { path, replaces, bytes } of contents.reverse()) {
    const file = join(root, path);
    if (replaces) {
      await replaceFile(file, bytes);
      continue;
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes, { flag: "wx" });
  }
  return writing
    .filter(({ kind }) => kind === "test")
    .map(({ path }) => places.get(path) as string);
}
