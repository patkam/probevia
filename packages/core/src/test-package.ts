import { createHash } from "node:crypto";
import { posix } from "node:path";
import {
  type FlowFile,
  isEnabled,
  parsePoolReference,
  type Step,
  type TestFile,
  uniquePrefix,
} from "@probevia/schema";
import { configFileName } from "./config.js";
import {
  type DataTable,
  isDataFile,
  tableIn,
  toDataSource,
} from "./data-table.js";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import { isTestFile, isYamlTest } from "./discover.js";
import { savedName } from "./expand.js";
import { flowSuffix, flowsFolder } from "./flows.js";
import { thumbnailsFolder } from "./picked-element.js";
import { parseFlow, parseTest, stepFields } from "./test-loader.js";
import { placeholdersIn } from "./variables.js";
import { testsFolder } from "./write-test.js";

export type PackedKind = "test" | "flow" | "data" | "file" | "picture";

export interface PackedFile {
  path: string;
  kind: PackedKind;
}

export interface PackageNeeds {
  environments: string[];
  targets: string[];
  variables: string[];
  secrets: string[];
  pools: string[];
}

interface PackedContent extends PackedFile {
  bytes: Buffer;
  uses: PackedFile[];
}

export interface PackedTest extends PackedContent {
  kind: "test";
  test: TestFile;
  table?: DataTable;
}

export interface PackedFlow extends PackedContent {
  kind: "flow";
  flow: FlowFile;
}

export interface PackedAsset extends PackedContent {
  kind: "data" | "file" | "picture";
}

export type PackedItem = PackedTest | PackedFlow | PackedAsset;

export type ReadPacked = (path: string) => Promise<Buffer | undefined>;

export interface TestPackage {
  items: Map<string, PackedItem>;
  missing: string[];
  problems: Diagnostic[];
}

const reservedName = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const unsafeSegment = /^\.|^$|[<>:"|?*\\\p{Cc}]|[. ]$/u;
const pictureName = /^[\w-]+\.png$/;

const isPicture = (path: string) =>
  posix.dirname(path) === thumbnailsFolder &&
  pictureName.test(posix.basename(path));

function isSafe(path: string): boolean {
  const segments = path.split("/");
  return (
    !segments.some(
      (segment) =>
        unsafeSegment.test(segment) ||
        reservedName.test(segment) ||
        segment.toLowerCase() === "node_modules",
    ) && path.toLowerCase() !== configFileName
  );
}

export function kindOfPacked(path: string): PackedKind | undefined {
  if (isPicture(path)) return "picture";
  if (!isSafe(path)) return undefined;
  if (path.startsWith(`${testsFolder}/`) && isYamlTest(path)) return "test";
  if (path.endsWith(flowSuffix)) {
    return path.startsWith(`${flowsFolder}/`) ? "flow" : undefined;
  }
  if (isTestFile(path)) return undefined;
  return isDataFile(path) ? "data" : "file";
}

const flowPath = (name: string) => `${flowsFolder}/${name}${flowSuffix}`;

export const plainPath = (path: string) =>
  /^[/\\]|^[a-z]:/i.test(path)
    ? path
    : posix.normalize(path.replaceAll("\\", "/"));

const listOf = (value: string | string[]) =>
  Array.isArray(value) ? value : [value];

function usesOf(steps: readonly Step[]): PackedFile[] {
  return steps.flatMap((step): PackedFile[] => {
    const picture: PackedFile[] =
      step.thumbnail === undefined
        ? []
        : [{ path: step.thumbnail, kind: "picture" }];
    if ("use" in step) {
      return [{ path: flowPath(step.use), kind: "flow" }, ...picture];
    }
    if (!("upload" in step)) return picture;
    const files = listOf(step.upload.files)
      .filter((file) => placeholdersIn(file).length === 0)
      .map((file): PackedFile => ({ path: plainPath(file), kind: "file" }));
    return [...files, ...picture];
  });
}

export const stepsOfTest = (test: TestFile): Step[] =>
  stepFields.flatMap((field) => test[field] ?? []);

function parseItem(path: string, kind: PackedKind, bytes: Buffer): PackedItem {
  if (kind === "test") {
    const { test } = parseTest(path, bytes.toString("utf8"));
    const data = test.data === undefined ? undefined : toDataSource(test.data);
    const uses = usesOf(stepsOfTest(test));
    if (data) uses.push({ path: plainPath(data.file), kind: "data" });
    return { path, kind, bytes, uses, test };
  }
  if (kind === "flow") {
    const { flow } = parseFlow(path, bytes.toString("utf8"));
    return { path, kind, bytes, uses: usesOf(flow.steps), flow };
  }
  return { path, kind, bytes, uses: [] };
}

export async function collectPackage(
  roots: readonly string[],
  read: ReadPacked,
): Promise<TestPackage> {
  const items = new Map<string, PackedItem>();
  const missing = new Set<string>();
  const problems: Diagnostic[] = [];
  const visited = new Set<string>();
  const orReport = async <Value>(
    path: string,
    action: () => Promise<Value> | Value,
  ): Promise<Value | undefined> => {
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof ProbeviaError)) throw error;
      problems.push(
        ...error.diagnostics.map((problem) => ({ file: path, ...problem })),
      );
      return undefined;
    }
  };
  const readTable = async (item: PackedTest) => {
    const used = item.uses.find(({ kind }) => kind === "data");
    const data = used && items.get(used.path);
    if (item.test.data === undefined || !data) return;
    const { sheet } = toDataSource(item.test.data);
    const table = await orReport(data.path, () =>
      tableIn(data.path, data.bytes, sheet),
    );
    if (table) item.table = table;
    else items.delete(data.path);
  };
  const visit = async ({ path, kind }: PackedFile): Promise<void> => {
    if (visited.has(path)) return;
    visited.add(path);
    const allowed = kindOfPacked(path);
    const isAllowed =
      allowed === kind || (allowed === "data" && kind === "file");
    const bytes = isAllowed ? await read(path) : undefined;
    if (!bytes) {
      if (kind !== "picture") missing.add(path);
      return;
    }
    const item = await orReport(path, () => parseItem(path, kind, bytes));
    if (!item) return;
    items.set(path, item);
    for (const next of item.uses) await visit(next);
    if (item.kind === "test") await readTable(item);
  };
  for (const path of roots) {
    const kind = kindOfPacked(path);
    if (kind) await visit({ path, kind });
    else missing.add(path);
  }
  return { items, missing: [...missing].sort(), problems };
}

export function reachedFrom(
  { items }: Pick<TestPackage, "items">,
  roots: Iterable<string>,
  goesThrough: (item: PackedItem) => boolean = () => true,
): Set<string> {
  const reached = new Set<string>();
  const visit = (path: string) => {
    const item = items.get(path);
    if (!item || reached.has(path)) return;
    reached.add(path);
    if (goesThrough(item)) for (const use of item.uses) visit(use.path);
  };
  for (const path of roots) visit(path);
  return reached;
}

const namesIn = (value: unknown): string[] => {
  if (typeof value === "string") return placeholdersIn(value);
  if (value === null || typeof value !== "object") return [];
  return Object.values(value).flatMap(namesIn);
};

const sorted = (names: Iterable<string>) => [...new Set(names)].sort();

export function needsOf({ items }: TestPackage): PackageNeeds {
  const names: string[] = [];
  const tests = [...items.values()].filter((item) => item.kind === "test");
  const variables: string[] = [];
  const read = (values: unknown, known: ReadonlySet<string>) => {
    const found = namesIn(values);
    names.push(...found);
    variables.push(
      ...found.filter(
        (name) =>
          !known.has(name) &&
          !name.startsWith("env.") &&
          !name.startsWith(uniquePrefix) &&
          !parsePoolReference(name),
      ),
    );
  };
  const readSteps = (
    steps: readonly Step[],
    known: ReadonlySet<string>,
    ofTest: ReadonlySet<string>,
    calls: readonly string[],
  ) => {
    for (const step of steps.filter(isEnabled)) {
      read(step, known);
      if (!("use" in step)) continue;
      const path = flowPath(step.use);
      const called = items.get(path);
      if (called?.kind !== "flow" || calls.includes(path)) continue;
      const { params = {}, steps: inner } = called.flow;
      read(params, ofTest);
      const own = new Set([...ofTest, ...Object.keys(params)]);
      readSteps(inner, own, ofTest, [...calls, path]);
    }
  };
  const savedIn = (steps: readonly Step[]) =>
    steps.flatMap((step) => savedName(step) ?? []);
  const savedInFlows = [...items.values()].flatMap((item) =>
    item.kind === "flow" ? savedIn(item.flow.steps) : [],
  );
  for (const { test, table } of tests) {
    const own = Object.keys(test.variables ?? {});
    read(test.variables, new Set());
    read(
      table?.rows.map(({ values }) => values),
      new Set(own),
    );
    const steps = stepsOfTest(test);
    const known = new Set([
      ...own,
      ...(table?.columns ?? []),
      ...savedIn(steps),
      ...savedInFlows,
    ]);
    readSteps(steps, known, known, []);
  }
  return {
    environments: sorted(tests.flatMap(({ test }) => test.env ?? [])),
    targets: sorted(tests.flatMap(({ test }) => test.target ?? [])),
    variables: sorted(variables),
    secrets: sorted(
      names
        .filter((name) => name.startsWith("env."))
        .map((name) => name.slice("env.".length)),
    ),
    pools: sorted(
      names.flatMap((name) => parsePoolReference(name)?.pool ?? []),
    ),
  };
}

export function versionOfFiles(files: Iterable<[string, Uint8Array]>): string {
  const hash = createHash("sha256");
  for (const [path, bytes] of files) {
    hash.update(`${JSON.stringify(path)}:${bytes.length}:`).update(bytes);
  }
  return hash.digest("hex");
}
