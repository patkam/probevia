import Papa from "papaparse";
import type { GridRow } from "./data-table.js";
import { ProbeviaError } from "./diagnostics.js";

type Encoding = "utf-8" | "utf-16le" | "windows-874";

interface CsvRow extends GridRow {
  start: number;
  end: number;
}

export interface CsvText {
  text: string;
  mark: string;
  encoding: Encoding;
}

interface CsvFile extends CsvText {
  delimiter: string;
  newline: string;
  rows: CsvRow[];
}

const byteOrderMark = "\ufeff";
const delimiters = [",", "\t", ";"];

function decode(bytes: Uint8Array): { text: string; encoding: Encoding } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: Buffer.from(bytes).toString("utf16le"),
      encoding: "utf-16le",
    };
  }
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    return { text: decoder.decode(bytes), encoding: "utf-8" };
  } catch {
    const decoder = new TextDecoder("windows-874");
    return { text: decoder.decode(bytes), encoding: "windows-874" };
  }
}

function thaiWindowsBytes(): Map<string, number> {
  const decoder = new TextDecoder("windows-874");
  return new Map(
    Array.from({ length: 256 }, (_, byte) => [
      decoder.decode(Uint8Array.of(byte)),
      byte,
    ]),
  );
}

export function decodeCsv(bytes: Uint8Array): CsvText {
  const { text, encoding } = decode(bytes);
  const mark = text.startsWith(byteOrderMark) ? byteOrderMark : "";
  return { text: text.slice(mark.length), mark, encoding };
}

export function encodeCsv(
  text: string,
  { mark, encoding }: Omit<CsvText, "text">,
): Uint8Array {
  if (encoding === "utf-16le") return Buffer.from(mark + text, "utf16le");
  if (encoding === "utf-8") return Buffer.from(mark + text);
  const known = thaiWindowsBytes();
  const bytes = [...text].map((char) => known.get(char));
  return bytes.includes(undefined)
    ? Buffer.from(byteOrderMark + text)
    : Uint8Array.from(bytes as number[]);
}

export function readCsv(file: string, bytes: Uint8Array): CsvFile {
  const decoded = decodeCsv(bytes);
  const { text } = decoded;
  const firstLine = /^\s*(.*)/.exec(text)?.[1] ?? "";
  const delimiter = delimiters.find((sign) => firstLine.includes(sign)) ?? ",";
  const newline = text.includes("\r\n")
    ? "\r\n"
    : text.includes("\n") || !text.includes("\r")
      ? "\n"
      : "\r";
  const rows: CsvRow[] = [];
  let start = 0;
  let line = 1;
  const fail = (message: string): never => {
    throw new ProbeviaError({ file, line, column: 1, message });
  };
  Papa.parse<string[]>(text, {
    delimiter,
    newline,
    step: ({ data, errors, meta }) => {
      const written = text.slice(start, meta.cursor);
      if (errors.some(({ type }) => type === "Quotes")) {
        fail('เครื่องหมาย " ในแถวนี้ไม่ครบคู่');
      }
      const content = written.endsWith(newline)
        ? written.slice(0, -newline.length)
        : written;
      if (!content.includes('"') && /[\r\n]/.test(content)) {
        fail("ไฟล์นี้ขึ้นบรรทัดใหม่หลายแบบปนกัน ให้เปิดแล้วบันทึกใหม่");
      }
      const end = start + content.length;
      rows.push({ line, cells: data, start, end });
      line += written.split(/\r\n|\r|\n/).length - 1;
      start = meta.cursor;
    },
  });
  return { ...decoded, delimiter, newline, rows };
}

function toLine(cells: readonly string[], { delimiter }: CsvFile): string {
  return Papa.unparse([[...cells]], { delimiter });
}

function rowAt({ rows }: CsvFile, line: number): CsvRow {
  return rows.find((row) => row.line === line) as CsvRow;
}

export function changeCsvCell(
  file: string,
  bytes: Uint8Array,
  line: number,
  column: number,
  value: string,
): Uint8Array {
  const csv = readCsv(file, bytes);
  const { cells, start, end } = rowAt(csv, line);
  const changed = [...cells];
  while (changed.length <= column) changed.push("");
  changed[column] = value;
  return encodeCsv(
    csv.text.slice(0, start) + toLine(changed, csv) + csv.text.slice(end),
    csv,
  );
}

export function extendCsv(
  file: string,
  bytes: Uint8Array,
  cells: readonly string[],
): Uint8Array {
  const csv = readCsv(file, bytes);
  const { text, newline } = csv;
  const before = text.endsWith(newline) ? text : text + newline;
  return encodeCsv(before + toLine(cells, csv) + newline, csv);
}

export function dropCsvRow(
  file: string,
  bytes: Uint8Array,
  line: number,
): Uint8Array {
  const csv = readCsv(file, bytes);
  const { start, end } = rowAt(csv, line);
  const rest = csv.text.slice(end);
  const after = rest.startsWith(csv.newline)
    ? rest.slice(csv.newline.length)
    : rest;
  return encodeCsv(csv.text.slice(0, start) + after, csv);
}
