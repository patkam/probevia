import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  addDataRow,
  FileChangedError,
  listDataFiles,
  openData,
  readDataTable,
  removeDataRow,
  setDataCell,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const csv = { file: "data/a.csv" };
const excel = { file: "data/a.xlsx" };

const withCsv = (text: string) => project({ "data/a.csv": text });

async function withBytes(bytes: Uint8Array, name = "a.csv") {
  const dir = await project({ "data/x": "" });
  await writeFile(join(dir, "data", name), bytes);
  return dir;
}

const textIn = (dir: string) => readFile(join(dir, csv.file), "utf8");

async function valuesIn(dir: string, source = csv) {
  const { rows } = await readDataTable(dir, source);
  return rows.map(({ values }) => values);
}

async function withExcel(fill: (workbook: ExcelJS.Workbook) => void) {
  const workbook = new ExcelJS.Workbook();
  fill(workbook);
  return withBytes(new Uint8Array(await workbook.xlsx.writeBuffer()), "a.xlsx");
}

describe("reading CSV", () => {
  const thai = "keyword,count\r\nหูฟัง,2\r\nสายชาร์จ,1\r\n";
  const expected = [
    { keyword: "หูฟัง", count: "2" },
    { keyword: "สายชาร์จ", count: "1" },
  ];
  const thaiWindows = Uint8Array.from(thai, (char) => {
    const code = char.charCodeAt(0);
    return code < 128 ? code : code - 0x0e00 + 0xa0;
  });

  it.each([
    ["UTF-8", Buffer.from(thai)],
    ["CSV UTF-8 of Excel", Buffer.from(`\ufeff${thai}`)],
    ["CSV of Excel on a Thai Windows", thaiWindows],
    [
      "Unicode text of Excel",
      Buffer.from(`\ufeff${thai.replaceAll(",", "\t")}`, "utf16le"),
    ],
    ["semicolons", Buffer.from(thai.replaceAll(",", ";"))],
    ["old Mac line ends", Buffer.from(thai.replaceAll("\r\n", "\r"))],
  ])("keeps Thai text from %s, also after a change", async (_name, bytes) => {
    const dir = await withBytes(bytes);
    expect(await valuesIn(dir)).toEqual(expected);
    const { version } = await openData(dir, csv);
    const change = { row: 2, column: "keyword", value: "ลำโพง" };
    await setDataCell(dir, csv, version, change);
    await setDataCell(dir, csv, (await openData(dir, csv)).version, {
      ...change,
      value: "สายชาร์จ",
    });
    expect([...(await readFile(join(dir, csv.file)))]).toEqual([...bytes]);
  });

  it("counts rows and lines around quotes and blank lines", async () => {
    const dir = await withCsv(
      'name,note\n\na,"1,2\n3"\n,\nb,"say ""hi"""\nc\n\n',
    );
    const { rows, columns } = await readDataTable(dir, csv);
    expect(columns).toEqual(["name", "note"]);
    expect(
      rows.map(({ number, line, label, values }) => [
        number,
        line,
        label,
        values.note,
      ]),
    ).toEqual([
      [1, 3, "a", "1,2\n3"],
      [2, 6, "b", 'say "hi"'],
      [3, 7, "c", ""],
    ]);
  });

  it("names a row by the first column that tells rows apart", async () => {
    const long = "ก".repeat(80);
    const dir = await withCsv(`path,password,word\n/,x1,${long}\n/,x2,b\n`);
    const { rows } = await readDataTable(dir, csv);
    expect(rows.map(({ label }) => label)).toEqual([`${"ก".repeat(60)}…`, "b"]);
    const same = await withCsv("path,word\n/,b\n/,b\n");
    expect((await readDataTable(same, csv)).rows[0]?.label).toBe("/");
    const secret = await withCsv("password\nx1\n");
    expect((await readDataTable(secret, csv)).rows[0]?.label).toBe("");
  });

  it.each([
    ["", undefined, "ว่าง"],
    ["\n\n", undefined, "ว่าง"],
    ["first name\na\n", 1, "เช่น first_name"],
    ["1st\na\n", 1, '"1st" ใช้ไม่ได้'],
    ["a,a\n1,2\n", 1, "ซ้ำกัน"],
    ["a,,b\n1,2,3\n", 1, "คอลัมน์ที่ 2 ไม่มีชื่อ"],
    ["a,b\n1,2\n1,2,3\n", 3, "มากกว่าจำนวนคอลัมน์"],
    ['a,b\n1,"2\n', 2, "ไม่ครบคู่"],
    ["a\r\nb\nc\r\n", 2, "ปนกัน"],
    [`a\n${"b\n".repeat(1001)}`, 1002, "มากกว่า 1000 แถว"],
  ])("explains what is wrong with %j", async (text, line, message) => {
    const dir = await withCsv(text);
    const [found] = await failure(() => readDataTable(dir, csv));
    expect(found).toMatchObject({ file: join(dir, csv.file) });
    expect(found?.line).toBe(line);
    expect(found?.message).toContain(message);
  });

  it.each([
    ["../a.csv", "อยู่นอกโฟลเดอร์"],
    ["data/a.txt", "เฉพาะไฟล์ .csv และ .xlsx"],
    ["data/b.csv", "ไม่พบไฟล์"],
    ["data", "เฉพาะไฟล์"],
  ])("cannot use %s", async (file, message) => {
    const dir = await withCsv("a\n1\n");
    const [found] = await failure(() => readDataTable(dir, { file }));
    expect(found?.file).toBeUndefined();
    expect(found?.message).toContain(message);
  });

  it("refuses a huge file, and a sheet of a CSV file", async () => {
    const dir = await withBytes(new Uint8Array(10 * 1024 * 1024 + 1));
    const [huge] = await failure(() => readDataTable(dir, csv));
    expect(huge?.message).toContain("10 MB");
    const small = await withCsv("a\n1\n");
    const [sheet] = await failure(() =>
      readDataTable(small, { ...csv, sheet: "one" }),
    );
    expect(sheet?.message).toContain(".xlsx เท่านั้น");
  });
});

describe("editing CSV", () => {
  it("changes only the row it was asked to", async () => {
    const dir = await withCsv('a,b\n"1",2\n"3",4\n5');
    const { version, growable, readOnly } = await openData(dir, csv);
    expect({ growable, readOnly }).toEqual({ growable: true, readOnly: false });
    const changed = await setDataCell(dir, csv, version, {
      row: 2,
      column: "b",
      value: 'x, "y"',
    });
    expect(await textIn(dir)).toBe('a,b\n"1",2\n3,"x, ""y"""\n5');
    expect(changed.rows[1]?.values.b).toBe('x, "y"');
    const filled = await setDataCell(dir, csv, changed.version, {
      row: 3,
      column: "b",
      value: "6",
    });
    expect(await textIn(dir)).toMatch(/\n5,6$/);
    const same = { row: 3, column: "b", value: "6" };
    await setDataCell(dir, csv, filled.version, same);
    await expect(setDataCell(dir, csv, version, same)).rejects.toThrow(
      FileChangedError,
    );
  });

  it("adds and removes rows", async () => {
    const dir = await withCsv("a,b\r\n1,2");
    const { version } = await openData(dir, csv);
    const added = await addDataRow(dir, csv, version, { b: "ใหม่" });
    expect(await textIn(dir)).toBe("a,b\r\n1,2\r\n,ใหม่\r\n");
    const fewer = await removeDataRow(dir, csv, added.version, 1);
    expect(await textIn(dir)).toBe("a,b\r\n,ใหม่\r\n");
    await removeDataRow(dir, csv, fewer.version, 1);
    expect((await openData(dir, csv)).rows).toEqual([]);
  });

  it("removes a last row without a line end", async () => {
    const dir = await withCsv("a\n1\n2");
    const { version } = await openData(dir, csv);
    await removeDataRow(dir, csv, version, 2);
    expect(await textIn(dir)).toBe("a\n1\n");
  });

  it("refuses unknown rows and columns", async () => {
    const dir = await withCsv("word\n1\n");
    const { version } = await openData(dir, csv);
    const [column] = await failure(() =>
      addDataRow(dir, csv, version, { wrod: "1" }),
    );
    expect(column?.message).toContain('หมายถึง "word"');
    const [row] = await failure(() => removeDataRow(dir, csv, version, 2));
    expect(row?.message).toContain("แถวที่ 2");
  });

  it("turns to UTF-8 when Thai Windows has no such character", async () => {
    const dir = await withBytes(Uint8Array.of(97, 10, 0xa1, 10));
    const { version } = await openData(dir, csv);
    const change = { row: 1, column: "a", value: "ก😀" };
    await setDataCell(dir, csv, version, change);
    expect(await textIn(dir)).toBe("\ufeffa\nก😀\n");
    expect(await valuesIn(dir)).toEqual([{ a: "ก😀" }]);
  });
});

describe("Excel files", () => {
  const products = (workbook: ExcelJS.Workbook) => {
    const first = workbook.addWorksheet("สินค้า & ราคา");
    first.addRow(["keyword", "price", "day", "note", "ready"]);
    first.addRow([
      "หูฟัง",
      1290.5,
      new Date("2026-12-23T00:00:00Z"),
      { richText: [{ text: "ตัว" }, { text: "หนา" }] },
      true,
    ]);
    first.addRow([]);
    first.addRow([
      "สายชาร์จ",
      0.1 + 0.2,
      new Date("2026-12-23T08:30:00Z"),
      { text: "ลิงก์", hyperlink: "https://example.com" },
    ]);
    first.getCell("B2").numFmt = "#,##0.00";
    workbook.addWorksheet("two").addRows([["word"], ["b"]]);
  };

  it("reads the first or the chosen sheet", async () => {
    const dir = await withExcel(products);
    const table = await readDataTable(dir, excel);
    expect(table.sheets).toEqual(["สินค้า & ราคา", "two"]);
    expect(table.rows.map(({ line, values }) => [line, values])).toEqual([
      [
        2,
        {
          keyword: "หูฟัง",
          price: "1290.5",
          day: "2026-12-23",
          note: "ตัวหนา",
          ready: "true",
        },
      ],
      [
        4,
        {
          keyword: "สายชาร์จ",
          price: "0.3",
          day: "2026-12-23 08:30:00",
          note: "ลิงก์",
          ready: "",
        },
      ],
    ]);
    const second = await readDataTable(dir, { ...excel, sheet: "two" });
    expect(second.rows[0]?.values).toEqual({ word: "b" });
    const [unknown] = await failure(() =>
      readDataTable(dir, { ...excel, sheet: "tow" }),
    );
    expect(unknown?.message).toContain('หมายถึง "two"');
  });

  it("changes one cell and leaves the rest of the workbook", async () => {
    const dir = await withExcel(products);
    let { version } = await openData(dir, excel);
    const changes = [
      { row: 1, column: "price", value: "1500" },
      { row: 1, column: "keyword", value: "<ลำโพง> & 'x'" },
      { row: 1, column: "note", value: "" },
      { row: 2, column: "ready", value: "เพิ่ง ใส่ " },
      { row: 2, column: "price", value: "ฟรี" },
    ];
    for (const change of changes) {
      const saved = await setDataCell(dir, excel, version, change);
      expect(saved.rows[change.row - 1]?.values[change.column]).toBe(
        change.value,
      );
      version = saved.version;
    }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(join(dir, excel.file));
    const [first, second] = workbook.worksheets;
    expect(first?.getCell("B2").value).toBe(1500);
    expect(first?.getCell("B2").numFmt).toBe("#,##0.00");
    expect(first?.getCell("C2").value).toEqual(
      new Date("2026-12-23T00:00:00Z"),
    );
    expect(second?.getCell("A2").value).toBe("b");
  });

  it("does not change files with formulas, nor add or remove rows", async () => {
    const dir = await withExcel((workbook) => {
      workbook.addWorksheet("one").addRows([
        ["a", "b"],
        [1, { formula: "A2*2", result: 2 }],
      ]);
    });
    const { version, readOnly, growable, rows } = await openData(dir, excel);
    expect({ readOnly, growable }).toEqual({
      readOnly: "formulas",
      growable: false,
    });
    expect(rows[0]?.values).toEqual({ a: "1", b: "2" });
    const [formula] = await failure(() =>
      setDataCell(dir, excel, version, { row: 1, column: "a", value: "3" }),
    );
    expect(formula?.message).toContain("มีสูตร");
    const [grow] = await failure(() => addDataRow(dir, excel, version, {}));
    expect(grow?.message).toContain("ใน Excel เท่านั้น");
  });

  it("points at formulas without a result", async () => {
    const dir = await withExcel((workbook) => {
      workbook.addWorksheet("one").addRows([
        ["a", "b"],
        [{ formula: "1+1" }, { error: "#N/A" } as ExcelJS.CellErrorValue],
      ]);
    });
    const found = await failure(() => readDataTable(dir, excel));
    expect(found.map(({ line, column }) => [line, column])).toEqual([
      [2, 1],
      [2, 2],
    ]);
    expect(found[1]?.message).toContain("B2");
  });

  it("explains files it cannot read", async () => {
    const broken = await withBytes(Buffer.from("no zip"), "a.xlsx");
    const [found] = await failure(() => readDataTable(broken, excel));
    expect(found?.message).toContain("อ่านไฟล์ Excel นี้ไม่ได้");
  });
});

it("lists the data files of a project", async () => {
  const dir = await project({
    "data/b.xlsx": "",
    "data/ก.CSV": "",
    "data/~$b.xlsx": "",
    "data/notes.txt": "",
    "a.csv": "",
    ".probevia/x.csv": "",
    "node_modules/x/x.csv": "",
    "probevia-results/x.csv": "",
  });
  expect(await listDataFiles(dir)).toEqual([
    "a.csv",
    "data/b.xlsx",
    "data/ก.CSV",
  ]);
});
