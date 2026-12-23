import type { CellValue, Workbook, Worksheet } from "exceljs";
import type JSZip from "jszip";
import type { Grid, GridRow } from "./data-table.js";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import { didYouMean } from "./suggest.js";

const significantDigits = 15;

export interface ExcelCell {
  line: number;
  column: number;
  value: string;
}

function columnName(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26
    ? letter
    : `${columnName(Math.floor(index / 26) - 1)}${letter}`;
}

function dateText(date: Date): string {
  const [day, time] = date.toISOString().slice(0, 19).split("T");
  return time === "00:00:00" ? (day as string) : `${day} ${time}`;
}

function textOf(value: CellValue | undefined): string | undefined {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return dateText(value);
  if (typeof value === "number") {
    return String(Number(value.toPrecision(significantDigits)));
  }
  if (typeof value !== "object") return String(value);
  if ("richText" in value) {
    return value.richText.map(({ text }) => text).join("");
  }
  if ("hyperlink" in value) return textOf(value.text);
  if ("error" in value) return undefined;
  return value.result === undefined ? undefined : textOf(value.result);
}

const hasFormula = (value: CellValue) =>
  value !== null &&
  typeof value === "object" &&
  ("formula" in value || "sharedFormula" in value);

async function loadWorkbook(
  file: string,
  bytes: Uint8Array,
): Promise<Workbook> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  try {
    const content = Uint8Array.from(bytes).buffer;
    await workbook.xlsx.load(content);
  } catch {
    throw new ProbeviaError({
      file,
      message:
        "อ่านไฟล์ Excel นี้ไม่ได้ ให้เปิดใน Excel แล้วบันทึกใหม่เป็น .xlsx โดยไม่ใส่รหัสผ่าน",
    });
  }
  return workbook;
}

function chooseSheet(
  file: string,
  workbook: Workbook,
  name: string | undefined,
): Worksheet {
  const names = workbook.worksheets.map((sheet) => sheet.name);
  const found =
    name === undefined ? workbook.worksheets[0] : workbook.getWorksheet(name);
  if (found) return found;
  throw new ProbeviaError(
    name === undefined
      ? { file, message: "ไฟล์นี้ไม่มี sheet" }
      : {
          message: `ไม่มี sheet "${name}"${didYouMean(name, names)} ที่มีคือ ${names.join(", ")}`,
        },
  );
}

export async function readExcel(
  file: string,
  bytes: Uint8Array,
  name: string | undefined,
): Promise<Grid> {
  const workbook = await loadWorkbook(file, bytes);
  const sheet = chooseSheet(file, workbook, name);
  const problems: Diagnostic[] = [];
  let hasFormulas = false;
  for (const each of workbook.worksheets) {
    each.eachRow((row) =>
      row.eachCell(({ value }) => {
        hasFormulas ||= hasFormula(value);
      }),
    );
  }
  const rows: GridRow[] = [];
  sheet.eachRow((row, line) => {
    const cells = Array.from({ length: row.cellCount }, (_, index) => {
      const text = textOf(row.getCell(index + 1).value);
      if (text !== undefined) return text;
      problems.push({
        file,
        line,
        column: index + 1,
        message: `ช่อง ${columnName(index)}${line} เป็นสูตรที่ยังไม่มีผลหรือผลผิด ให้แก้ใน Excel แล้วบันทึก`,
      });
      return "";
    });
    rows.push({ line, cells });
  });
  if (problems.length > 0) throw new ProbeviaError(problems);
  return {
    rows,
    sheet: sheet.name,
    sheets: workbook.worksheets.map((each) => each.name),
    hasFormulas,
  };
}

const xmlSigns: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

const escapeXml = (text: string) =>
  text.replace(/[&<>"]/g, (sign) => xmlSigns[sign] as string);

function attribute(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

function tagWith(
  xml: string,
  tag: string,
  name: string,
  value: string,
): string | undefined {
  return [...xml.matchAll(new RegExp(`<${tag}\\s[^>]*>`, "g"))]
    .map(([found]) => found)
    .find((found) => attribute(found, name) === value);
}

async function sheetPath(
  archive: JSZip,
  sheet: string,
): Promise<string | undefined> {
  const read = async (path: string) =>
    (await archive.file(path)?.async("string")) ?? "";
  const tag = tagWith(
    await read("xl/workbook.xml"),
    "sheet",
    "name",
    escapeXml(sheet),
  );
  const id = tag && attribute(tag, "r:id");
  if (!id) return undefined;
  const relations = await read("xl/_rels/workbook.xml.rels");
  const relation = tagWith(relations, "Relationship", "Id", id);
  const target = relation && attribute(relation, "Target");
  if (!target) return undefined;
  return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
}

const columnNumber = (name: string) =>
  [...name].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);

function cellXml(
  { line, column, value }: ExcelCell,
  former: string | undefined,
): string {
  const style = former && attribute(former, "s");
  const start = `<c r="${columnName(column)}${line}"${style ? ` s="${style}"` : ""}`;
  if (value === "") return `${start}/>`;
  const isNumber =
    former !== undefined &&
    ["n", undefined].includes(attribute(former, "t")) &&
    String(Number(value)) === value;
  return isNumber
    ? `${start}><v>${value}</v></c>`
    : `${start} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function patchRow(row: string, cell: ExcelCell): string {
  const cells = [...row.matchAll(/<c\s[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)];
  const reference = `${columnName(cell.column)}${cell.line}`;
  const splice = (from: number, to: number, xml: string) =>
    row.slice(0, from) + xml + row.slice(to);
  for (const { 0: found, index } of cells) {
    const place = attribute(found, "r") ?? "";
    const written = cellXml(cell, found);
    if (place === reference) {
      return splice(index, index + found.length, written);
    }
    if (columnNumber(place.replace(/\d+$/, "")) > cell.column + 1) {
      return splice(index, index, cellXml(cell, undefined));
    }
  }
  const end = row.lastIndexOf("</row>");
  return splice(end, end, cellXml(cell, undefined));
}

export async function changeExcelCell(
  file: string,
  bytes: Uint8Array,
  sheet: string,
  cell: ExcelCell,
): Promise<Uint8Array> {
  const { default: Zip } = await import("jszip");
  const archive = await Zip.loadAsync(bytes);
  const path = await sheetPath(archive, sheet);
  const xml = path && (await archive.file(path)?.async("string"));
  const row =
    xml &&
    [...xml.matchAll(/<row\s[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)].find(
      ([found]) => attribute(found, "r") === String(cell.line),
    );
  if (!path || !row) {
    throw new ProbeviaError({
      file,
      line: cell.line,
      message: "แก้ช่องนี้จากแอปไม่ได้ ให้แก้ใน Excel แทน",
    });
  }
  const end = row.index + row[0].length;
  archive.file(
    path,
    xml.slice(0, row.index) + patchRow(row[0], cell) + xml.slice(end),
  );
  return archive.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
