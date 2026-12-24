import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  english,
  missingEnvironmentValue,
  textOf,
  toEngineMessage,
  translate,
} from "../src/index.js";

const packages = fileURLToPath(new URL("../../", import.meta.url));
const thai = /\p{Script=Thai}/u;

function templateOf(node: ts.Node): string | undefined {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (!ts.isTemplateExpression(node)) return undefined;
  const parts = node.templateSpans.map(
    ({ literal }, index) => `{${index}}${literal.text}`,
  );
  return [node.head.text, ...parts].join("");
}

function isDescription({ parent }: ts.Node): boolean {
  return (
    ts.isCallExpression(parent) &&
    ts.isPropertyAccessExpression(parent.expression) &&
    parent.expression.name.text === "describe"
  );
}

function thaiTexts(name: string): string[] {
  const folder = join(packages, name, "src");
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const text = templateOf(node);
    if (text !== undefined && thai.test(text) && !isDescription(node)) {
      found.push(text);
    }
    ts.forEachChild(node, visit);
  };
  for (const file of readdirSync(folder).filter((n) => n.endsWith(".ts"))) {
    const text = readFileSync(join(folder, file), "utf8");
    visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  }
  return found;
}

const sources = ["schema", "core", "driver-web"].flatMap(thaiTexts);

describe("the English catalogue", () => {
  it("has every Thai message of the engine", () => {
    expect(sources.length).toBeGreaterThan(100);
    expect(sources.filter((text) => !Object.hasOwn(english, text))).toEqual([]);
  });

  it("has no message that the engine no longer sends", () => {
    const joined = (key: string) =>
      sources.some(
        (text) =>
          key.startsWith("{0}") &&
          key.slice(3).replace(/\{\d\}/g, "") === text.replace(/\{\d\}/g, ""),
      );
    expect(
      Object.keys(english).filter(
        (key) => !sources.includes(key) && !joined(key),
      ),
    ).toEqual([]);
  });

  it("is in English and keeps every value", () => {
    const slots = (text: string) => text.match(/\{\d\}/g)?.sort() ?? [];
    for (const [key, text] of Object.entries(english)) {
      expect(text).not.toMatch(thai);
      expect(slots(text)).toEqual(slots(key));
    }
  });
});

describe("translate", () => {
  it.each([
    ["ไม่พบค่า", "found no value"],
    [
      'ไม่พบ element button "ส่ง" (รอ 10000 ms)',
      'The element button "ส่ง" was not found (waited 10000 ms)',
    ],
    [
      "เปิด http://localhost:1/ ไม่ได้: net::ERR_CONNECTION_REFUSED",
      "http://localhost:1/ could not be opened: net::ERR_CONNECTION_REFUSED",
    ],
    [
      "คาดว่ามี อย่างน้อย 1 และ ไม่เกิน 3 รายการ แต่เจอ 0 (รอ 50 ms)",
      "Expected at least 1 and at most 3 items, but found 0 (waited 50 ms)",
    ],
    [
      'step "clik" ไม่รู้จัก หมายถึง "click" ใช่ไหม',
      'Unknown step "clik". Did you mean "click"?',
    ],
    ['step "xyz" ไม่รู้จัก', 'Unknown step "xyz".'],
    [
      'ต้องเป็นข้อความ ใส่เครื่องหมายคำพูดครอบ เช่น "12"',
      'Must be text. Put it in quotes, such as "12"',
    ],
    [
      "คำสั่งจบด้วย exit code 2 แต่คาดว่า exit code 0\nno such file\nจบ",
      "The command ended with exit code 2, but expected exit code 0\nno such file\nจบ",
    ],
    [
      'กล่องข้อความ: คาดว่าเป็น "a" แต่เจอ "b" (รอ 50 ms)',
      'Message box: Expected "a", but found "b" (waited 50 ms)',
    ],
    [
      'css "p": ไม่พบส่วนที่ตรงกับ /x: y/ ใน "a" (รอ 50 ms)',
      'css "p": Nothing matches /x: y/ in "a" (waited 50 ms)',
    ],
    ["ไม่พบ ffmpeg\nไม่พบค่า", "ffmpeg was not found\nfound no value"],
    ["เว็บนี้ปิดอยู่", "เว็บนี้ปิดอยู่"],
    ["strict mode violation", "strict mode violation"],
  ])("turns %s into English", (text, expected) => {
    expect(translate(text, "en")).toBe(expected);
    expect(translate(text, "th")).toBe(text);
  });

  it("gives the key and the values of a message", () => {
    const message = toEngineMessage("ไม่พบไฟล์ data/a.csv");
    expect(message).toEqual({
      text: "ไม่พบไฟล์ data/a.csv",
      key: "ไม่พบไฟล์ {0}",
      params: ["data/a.csv"],
    });
    expect(textOf(message, "en")).toBe("The file data/a.csv was not found");
    expect(toEngineMessage("ไม่พบค่า").params).toEqual([]);
    expect(textOf({ text: "x", key: "ไม่พบไฟล์ {0}" }, "en")).toBe(
      "The file  was not found",
    );
  });
});

it("translates what follows the name of an element", () => {
  expect(
    translate('css ".name": คาดว่ามีคำว่า "a: b" แต่เจอ "c" (รอ 1000 ms)', "en"),
  ).toBe(
    'css ".name": Expected it to contain "a: b", but found "c" (waited 1000 ms)',
  );
});

it("knows which environment value a message says is missing", () => {
  const text =
    "ไม่พบค่าของ env.QA_PASSWORD ตั้งใน .env หรือ environment variable ของเครื่อง";
  expect(missingEnvironmentValue(toEngineMessage(text))).toBe("QA_PASSWORD");
  expect(missingEnvironmentValue({ text: "other" })).toBeUndefined();
});
