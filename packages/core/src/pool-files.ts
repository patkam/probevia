import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  type PoolReference,
  type PoolSettings,
  poolNameSchema,
  variableNameRule,
  variableNameSchema,
} from "@probevia/schema";
import { type CsvError, parse } from "csv-parse/sync";
import { decodeCsv, encodeCsv } from "./csv-file.js";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import { safeFileName } from "./file-names.js";
import { replaceFile } from "./replace-file.js";
import { looksSecret } from "./secrets.js";
import { didYouMean } from "./suggest.js";

export const poolsFolder = "pools";
export const withoutEnvironment = "default";

const suffix = ".csv";

export type PoolValues = Readonly<Record<string, string>>;

export interface PoolRow {
  key: string;
  number: number;
  values: PoolValues;
}

export interface PoolSeed {
  name: string;
  file: string;
  columns: string[];
  rows: PoolRow[];
}

export interface PoolEntry {
  seed?: PoolSeed;
  diagnostics: Diagnostic[];
}

export type PoolLibrary = ReadonlyMap<string, PoolEntry>;

export type PoolSettingsByName = Readonly<Record<string, PoolSettings>>;

function sorted(values: PoolValues): [string, string][] {
  return Object.entries(values).sort(([left], [right]) =>
    left < right ? -1 : 1,
  );
}

function keyOf(values: PoolValues): string {
  return createHash("sha256")
    .update(JSON.stringify(sorted(values)))
    .digest("hex");
}

export function isSecretColumn(
  settings: PoolSettingsByName,
  pool: string,
  column: string,
): boolean {
  return (
    looksSecret(column) || (settings[pool]?.secret?.includes(column) ?? false)
  );
}

export function shownValues(
  settings: PoolSettingsByName,
  pool: string,
  values: PoolValues,
): Record<string, string> {
  return Object.fromEntries(
    sorted(values).filter(
      ([column]) => !isSecretColumn(settings, pool, column),
    ),
  );
}

function poolFolder(root: string, environment: string): string {
  return join(root, poolsFolder, safeFileName(environment));
}

export function poolFile(
  root: string,
  environment: string,
  name: string,
): string {
  return join(poolFolder(root, environment), `${name}${suffix}`);
}

function parseTable(file: string, text: string): string[][] {
  try {
    return parse(text, { bom: true, skip_empty_lines: true, trim: true });
  } catch (error) {
    const { code, lines } = error as CsvError;
    const line = Number(lines);
    throw new ProbeviaError({
      file,
      line,
      message:
        code === "CSV_RECORD_INCONSISTENT_FIELDS_LENGTH"
          ? "จำนวนช่องไม่เท่ากับหัวตาราง"
          : "CSV ผิดรูปแบบ ตรวจเครื่องหมายคำพูดในไฟล์",
    });
  }
}

export function parseSeed(
  name: string,
  file: string,
  text: string,
  known: readonly string[] = [],
): PoolSeed {
  const table = parseTable(file, text);
  const [first] = table;
  const names = known.map((column) => column.toLowerCase());
  const startsWithRow =
    first?.length === known.length &&
    !first.some((cell) => names.includes(cell.toLowerCase()));
  const columns = startsWithRow ? [...known] : first;
  const records = startsWithRow ? table : table.slice(1);
  if (!columns) {
    throw new ProbeviaError({
      file,
      message: "ไฟล์นี้ว่าง บรรทัดแรกต้องเป็นชื่อคอลัมน์",
    });
  }
  const problems = columns.flatMap((column, index) => {
    if (!variableNameSchema.safeParse(column).success) {
      return [`ชื่อคอลัมน์ "${column}" ใช้ไม่ได้ ${variableNameRule}`];
    }
    return columns.indexOf(column) < index ? [`มีคอลัมน์ "${column}" ซ้ำกัน`] : [];
  });
  if (problems.length > 0) {
    throw new ProbeviaError(
      problems.map((message) => ({ file, line: 1, message })),
    );
  }
  const rows = new Map<string, PoolRow>();
  for (const [index, record] of records.entries()) {
    const values = Object.fromEntries(
      columns.map((column, at) => [column, record[at] as string]),
    );
    const key = keyOf(values);
    if (!rows.has(key)) rows.set(key, { key, number: index + 1, values });
  }
  return { name, file, columns, rows: [...rows.values()] };
}

export function readSeed(name: string, file: string): PoolSeed {
  return parseSeed(name, file, decodeCsv(readFileSync(file)).text);
}

function namesIn(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((entry) => entry.endsWith(suffix))
    .map((entry) => entry.slice(0, -suffix.length))
    .filter((name) => poolNameSchema.safeParse(name).success)
    .sort();
}

export function loadPools(
  root: string,
  environment = withoutEnvironment,
): PoolLibrary {
  const names = namesIn(poolFolder(root, environment));
  return new Map(
    names.map((name): [string, PoolEntry] => {
      try {
        const seed = readSeed(name, poolFile(root, environment, name));
        return [name, { seed, diagnostics: [] }];
      } catch (error) {
        if (!(error instanceof ProbeviaError)) throw error;
        return [name, { diagnostics: error.diagnostics }];
      }
    }),
  );
}

export function missingPool(library: PoolLibrary, pool: string): string {
  const names = [...library.keys()];
  const listed = names.length > 0 ? names.join(", ") : "ยังไม่มี";
  return `ไม่มี pool "${pool}" ใน environment นี้${didYouMean(pool, names)} ที่มีคือ ${listed}`;
}

export function poolProblem(
  library: PoolLibrary,
  { pool, column }: PoolReference,
): string | undefined {
  const entry = library.get(pool);
  if (!entry) return missingPool(library, pool);
  const { columns } = entry.seed ?? {};
  if (!columns || columns.includes(column)) return undefined;
  return `pool "${pool}" ไม่มีคอลัมน์ "${column}"${didYouMean(column, columns)} ที่มีคือ ${columns.join(", ")}`;
}

const needsQuotes = /[",\r\n]|^\s|\s$/;

function writeLine(cells: readonly string[]): string {
  const line = cells.map((cell) =>
    needsQuotes.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell,
  );
  return cells.length === 1 && cells[0] === "" ? '""\n' : `${line.join(",")}\n`;
}

export interface SeedImport {
  added: number;
  repeated: number;
}

export async function addToSeed(
  file: string,
  given: PoolSeed,
): Promise<SeedImport> {
  const existing = decodeCsv(
    existsSync(file) ? readFileSync(file) : Buffer.alloc(0),
  );
  const current =
    existing.text.trim() === ""
      ? undefined
      : parseSeed(given.name, file, existing.text);
  const columns = current?.columns ?? given.columns;
  if ([...columns].sort().join() !== [...given.columns].sort().join()) {
    throw new ProbeviaError({
      file: given.file,
      message: `คอลัมน์ไม่ตรงกับ pool "${given.name}" ที่มีคือ ${columns.join(", ")}`,
    });
  }
  const known = new Set(current?.rows.map(({ key }) => key));
  const added = given.rows.filter(({ key }) => !known.has(key));
  const start = current
    ? existing.text.replace(/\n?$/, "\n")
    : writeLine(columns);
  const text =
    start +
    added
      .map(({ values }) =>
        writeLine(columns.map((column) => values[column] as string)),
      )
      .join("");
  if (existsSync(file)) await replaceFile(file, encodeCsv(text, existing));
  else {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, { flag: "wx" });
  }
  return { added: added.length, repeated: given.rows.length - added.length };
}
