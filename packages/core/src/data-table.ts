import { stat } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve } from "node:path";
import {
  type DataSource,
  variableNamePattern,
  variableNameRule,
} from "@probevia/schema";
import glob from "fast-glob";
import { changeCsvCell, dropCsvRow, extendCsv, readCsv } from "./csv-file.js";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import { FileChangedError, versionOf } from "./edit-steps.js";
import { changeExcelCell, readExcel } from "./excel-file.js";
import { readBytes, replaceFile } from "./replace-file.js";
import { looksSecret } from "./secrets.js";
import { didYouMean } from "./suggest.js";

type Values = Readonly<Record<string, string>>;

export interface GridRow {
  line: number;
  cells: string[];
}

export interface Grid {
  rows: GridRow[];
  sheet?: string;
  sheets?: string[];
  hasFormulas?: boolean;
}

export interface RowPlace {
  number: number;
  label: string;
  file: string;
  line: number;
}

export interface DataRow extends RowPlace {
  values: Values;
}

export interface DataTable {
  file: string;
  sheet?: string;
  sheets?: string[];
  columns: string[];
  rows: DataRow[];
}

export interface OpenedData extends DataTable {
  version: string;
  readOnly: "formulas" | false;
  growable: boolean;
}

const longestLabel = 60;
const mostRows = 1000;
const largestFile = 10 * 1024 * 1024;
const extensions = [".csv", ".xlsx"];

const isExcel = (file: string) => extname(file).toLowerCase() === ".xlsx";

export const isDataFile = (file: string) =>
  extensions.includes(extname(file).toLowerCase());

export function toDataSource(data: string | DataSource): DataSource {
  return typeof data === "string" ? { file: data } : data;
}

function insideProject(root: string, path: string): string {
  const file = resolve(root, path);
  const inside = relative(root, file);
  if (inside.startsWith("..") || isAbsolute(inside)) {
    throw new ProbeviaError({ message: `"${path}" อยู่นอกโฟลเดอร์ของ project` });
  }
  if (!isDataFile(file)) {
    throw new ProbeviaError({
      message: `"${path}" ใช้เป็นข้อมูลทดสอบไม่ได้ ใช้ได้เฉพาะไฟล์ .csv และ .xlsx`,
    });
  }
  return file;
}

async function readData(file: string, path: string): Promise<Buffer> {
  const found = await stat(file).catch(() => undefined);
  if (!found?.isFile()) {
    throw new ProbeviaError({ message: `ไม่พบไฟล์ข้อมูลทดสอบ ${path}` });
  }
  if (found.size > largestFile) {
    throw new ProbeviaError({
      file,
      message: "ไฟล์ข้อมูลทดสอบใหญ่กว่า 10 MB ให้แบ่งเป็นหลายไฟล์",
    });
  }
  return readBytes(file);
}

function headerProblem(
  name: string,
  index: number,
  names: readonly string[],
): string | undefined {
  if (!variableNamePattern.test(name)) {
    const joined = name.trim().replace(/[\s-]+/g, "_");
    return variableNamePattern.test(joined)
      ? `ชื่อคอลัมน์ "${name}" ใช้ไม่ได้ ${variableNameRule} เช่น ${joined}`
      : `ชื่อคอลัมน์ "${name}" ใช้ไม่ได้ ${variableNameRule}`;
  }
  return names.indexOf(name) < index ? `ชื่อคอลัมน์ "${name}" ซ้ำกัน` : undefined;
}

function labelColumn(
  columns: readonly string[],
  rows: readonly Values[],
): string | undefined {
  const shown = columns.filter((name) => !looksSecret(name));
  const tellsApart = (name: string) =>
    new Set(rows.map((values) => values[name])).size === rows.length;
  return shown.find(tellsApart) ?? shown[0];
}

function shorten(text: string): string {
  const characters = [...text.replace(/\s+/g, " ").trim()];
  return characters.length > longestLabel
    ? `${characters.slice(0, longestLabel).join("")}…`
    : characters.join("");
}

function toTable(file: string, grid: Grid): DataTable {
  const problems: Diagnostic[] = [];
  const report = (line: number, message: string) =>
    problems.push({ file, line, column: 1, message });
  const filled = grid.rows.filter(({ cells }) =>
    cells.some((cell) => cell.trim() !== ""),
  );
  const [header, ...body] = filled;
  if (!header) {
    throw new ProbeviaError({
      file,
      message: "ไฟล์นี้ว่าง บรรทัดแรกต้องเป็นชื่อคอลัมน์",
    });
  }
  const names = header.cells.map((name) => name.trim());
  while (names.at(-1) === "") names.pop();
  for (const [index, name] of names.entries()) {
    if (name === "") {
      report(header.line, `คอลัมน์ที่ ${index + 1} ไม่มีชื่อ`);
      continue;
    }
    const problem = headerProblem(name, index, names);
    if (problem) report(header.line, problem);
  }
  if (body.length > mostRows) {
    report(
      (body[mostRows] as GridRow).line,
      `มีมากกว่า ${mostRows} แถว ให้แบ่งเป็นหลายไฟล์`,
    );
  }
  const read = body.map(({ line, cells }) => {
    if (cells.slice(names.length).some((cell) => cell.trim() !== "")) {
      report(
        line,
        `แถวนี้มีค่ามากกว่าจำนวนคอลัมน์ ซึ่งมี ${names.length} คอลัมน์ ค่าที่มีเครื่องหมายคั่นต้องอยู่ใน "..."`,
      );
    }
    const values = Object.fromEntries(
      names.map((name, column) => [name, cells[column] ?? ""]),
    );
    return { line, values };
  });
  if (problems.length > 0) throw new ProbeviaError(problems);
  const naming = labelColumn(
    names,
    read.map(({ values }) => values),
  );
  const rows = read.map(({ line, values }, index) => ({
    number: index + 1,
    label: naming === undefined ? "" : shorten(values[naming] ?? ""),
    file,
    line,
    values,
  }));
  return {
    file,
    ...(grid.sheet === undefined ? {} : { sheet: grid.sheet }),
    ...(grid.sheets === undefined ? {} : { sheets: grid.sheets }),
    columns: names,
    rows,
  };
}

function gridOf(
  file: string,
  bytes: Uint8Array,
  sheet: string | undefined,
): Promise<Grid> | Grid {
  if (isExcel(file)) return readExcel(file, bytes, sheet);
  if (sheet !== undefined) {
    throw new ProbeviaError({ message: "sheet ใช้ได้กับไฟล์ .xlsx เท่านั้น" });
  }
  return { rows: readCsv(file, bytes).rows };
}

export async function tableIn(
  file: string,
  bytes: Uint8Array,
  sheet: string | undefined,
): Promise<DataTable> {
  return toTable(file, await gridOf(file, bytes, sheet));
}

export async function readDataTable(
  root: string,
  source: DataSource,
): Promise<DataTable> {
  const file = insideProject(root, source.file);
  const bytes = await readData(file, source.file);
  return tableIn(file, bytes, source.sheet);
}

async function toOpened(
  file: string,
  bytes: Uint8Array,
  sheet: string | undefined,
): Promise<OpenedData> {
  const grid = await gridOf(file, bytes, sheet);
  return {
    ...toTable(file, grid),
    version: versionOf(bytes),
    readOnly: grid.hasFormulas ? "formulas" : false,
    growable: !isExcel(file),
  };
}

export async function openData(
  root: string,
  source: DataSource,
): Promise<OpenedData> {
  const file = insideProject(root, source.file);
  return toOpened(file, await readData(file, source.file), source.sheet);
}

export async function listDataFiles(root: string): Promise<string[]> {
  const found = await glob("**/*.{csv,xlsx}", {
    cwd: root,
    caseSensitiveMatch: false,
    ignore: ["**/node_modules/**", "**/.*/**", "probevia-results/**", "**/~$*"],
  });
  return found.sort();
}

type Edit = (
  bytes: Uint8Array,
  table: OpenedData,
) => Uint8Array | Promise<Uint8Array>;

async function editData(
  root: string,
  source: DataSource,
  version: string,
  edit: Edit,
): Promise<OpenedData> {
  const file = insideProject(root, source.file);
  const bytes = await readData(file, source.file);
  if (versionOf(bytes) !== version) throw new FileChangedError(file);
  const table = await toOpened(file, bytes, source.sheet);
  const written = await edit(bytes, table);
  const updated = await toOpened(file, written, source.sheet);
  try {
    await replaceFile(file, written);
  } catch (error) {
    const { code = "" } = error as NodeJS.ErrnoException;
    if (!["EPERM", "EACCES", "EBUSY"].includes(code)) throw error;
    throw new ProbeviaError({
      file,
      message: "บันทึกไม่ได้ เพราะไฟล์นี้เปิดอยู่ในโปรแกรมอื่น ให้ปิดก่อนแล้วลองใหม่",
    });
  }
  return updated;
}

function columnIndex({ file, columns }: DataTable, column: string): number {
  const index = columns.indexOf(column);
  if (index !== -1) return index;
  throw new ProbeviaError({
    file,
    message: `ไม่มีคอลัมน์ "${column}"${didYouMean(column, columns)}`,
  });
}

function rowOf({ file, rows }: DataTable, number: number): DataRow {
  const row = rows[number - 1];
  if (row) return row;
  throw new ProbeviaError({ file, message: `ไม่มีข้อมูลแถวที่ ${number}` });
}

function onlyCsv(file: string): void {
  if (!isExcel(file)) return;
  throw new ProbeviaError({
    file,
    message: "เพิ่มและลบแถวของไฟล์ .xlsx ได้ใน Excel เท่านั้น",
  });
}

export interface CellChange {
  row: number;
  column: string;
  value: string;
}

export function setDataCell(
  root: string,
  source: DataSource,
  version: string,
  { row, column, value }: CellChange,
): Promise<OpenedData> {
  return editData(root, source, version, async (bytes, table) => {
    const index = columnIndex(table, column);
    const { line, values } = rowOf(table, row);
    if (values[column] === value) return bytes;
    if (!isExcel(table.file)) {
      return changeCsvCell(table.file, bytes, line, index, value);
    }
    if (table.readOnly) {
      throw new ProbeviaError({
        file: table.file,
        message: "ไฟล์นี้มีสูตร ให้แก้ใน Excel เพื่อให้สูตรคำนวณใหม่",
      });
    }
    const written = await changeExcelCell(
      table.file,
      bytes,
      table.sheet as string,
      { line, column: index, value },
    );
    const { rows } = await readExcel(table.file, written, table.sheet);
    const saved = rows.find((other) => other.line === line)?.cells[index] ?? "";
    if (saved === value) return written;
    throw new ProbeviaError({
      file: table.file,
      line,
      message: "แก้ช่องนี้จากแอปไม่ได้ ให้แก้ใน Excel แทน",
    });
  });
}

export function addDataRow(
  root: string,
  source: DataSource,
  version: string,
  values: Values,
): Promise<OpenedData> {
  return editData(root, source, version, (bytes, table) => {
    onlyCsv(table.file);
    for (const name of Object.keys(values)) columnIndex(table, name);
    const cells = table.columns.map((name) => values[name] ?? "");
    return extendCsv(table.file, bytes, cells);
  });
}

export function removeDataRow(
  root: string,
  source: DataSource,
  version: string,
  number: number,
): Promise<OpenedData> {
  return editData(root, source, version, (bytes, table) => {
    onlyCsv(table.file);
    return dropCsvRow(table.file, bytes, rowOf(table, number).line);
  });
}

export function rowTitle({ number, label }: RowPlace): string {
  return label === "" ? `แถวที่ ${number}` : `แถวที่ ${number}: ${label}`;
}
