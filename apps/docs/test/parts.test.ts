import type { Root } from "mdast";
import { expect, it } from "vitest";
import { readPicture } from "../src/picture-size";
import { minutesToRead } from "../src/reading-time";
import { termPattern } from "../src/remark/glossary-links";
import { hrefOf } from "../src/remark/page-links";
import { slug } from "../src/slug";
import { textOf } from "../src/text-of";

it("makes anchors that keep Thai vowels", () => {
  expect(slug("ผลที่ได้ (ดี)")).toBe("ผลที่ได้-ดี");
  expect(slug("Run it, and see")).toBe("run-it-and-see");
});

it("matches the longest term and only whole English words", () => {
  const pattern = termPattern([
    { id: "a", name: "", words: ["pool", "data pool", "ตัวแปร"], meaning: "" },
  ]);
  expect("A data pool, pooling, ใช้ตัวแปรได้".match(pattern)).toEqual([
    "data pool",
    "ตัวแปร",
  ]);
});

it("turns page names into addresses and refuses unknown ones", () => {
  expect(hrefOf("cli", "en")).toBe("/en/cli");
  expect(hrefOf("glossary#har", "th")).toBe("/th/glossary#har");
  expect(hrefOf("practice", "th")).toBe("/th/practice");
  expect(hrefOf("https://a.test", "th")).toBe("https://a.test");
  expect(hrefOf("web:download", "en")).toBe(
    "http://localhost:3000/en/download?lang=en",
  );
  expect(() => hrefOf("nowhere", "en")).toThrow("nowhere");
});

it("counts Thai words without spaces", () => {
  expect(minutesToRead("", "th")).toBe(1);
  expect(minutesToRead("ทดสอบเว็บไซต์ ".repeat(300), "th")).toBeGreaterThan(1);
});

it("reads the text of nodes, not of other values", () => {
  const tree: Root = {
    type: "root",
    children: [
      { type: "paragraph", children: [{ type: "text", value: "a" }] },
      { type: "html", value: "<b>" },
      { type: "thematicBreak" },
    ],
  };
  expect(textOf(tree).trim()).toBe("a");
});

it("reads only pictures of the expected kind", () => {
  expect(() => readPicture("../src/app/icon.svg")).toThrow("WebP");
});
