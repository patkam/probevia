import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { locales } from "@probevia/ui/lib/locale";
import { describe, expect, it } from "vitest";
import {
  docPath,
  footerLinks,
  languageLinks,
  navLinks,
  webPath,
} from "../src/links";
import { docIds, docPage, docPages, isDocId, neighbours } from "../src/pages";
import { findPages, normalise, plainText, searchEntries } from "../src/search";
import { contentFile, contentFolder, readSource } from "../src/source";
import { docsText } from "../src/text";

const folder = join(import.meta.dirname, "..", "content");

describe("pages", () => {
  it("ทุกหน้ามีไฟล์ทั้งไทยและ English", () => {
    for (const locale of locales) {
      for (const id of docIds) {
        expect(existsSync(join(folder, locale, `${id}.mdx`))).toBe(true);
      }
    }
    expect(docPages.map((page) => page.id)).toEqual([...docIds]);
  });

  it("หาหน้า ก่อนหน้า และถัดไป", () => {
    expect(isDocId("cli")).toBe(true);
    expect(isDocId("nope")).toBe(false);
    expect(docPage("yaml").section).toBe("dev");
    expect(neighbours("quick-start").previous).toBeUndefined();
    expect(neighbours("quick-start").next?.id).toBe("record");
    expect(neighbours("ci").next).toBeUndefined();
  });

  it("หน้าของ QA ไม่มี YAML หรือคำสั่ง terminal", () => {
    for (const locale of locales) {
      for (const page of docPages.filter((doc) => doc.section === "qa")) {
        const source = readFileSync(
          join(folder, locale, `${page.id}.mdx`),
          "utf8",
        );
        expect(source).not.toContain("```");
      }
    }
  });

  it("ลิงก์ภายใน docs ชี้ไปหน้าที่มีอยู่จริง", () => {
    for (const locale of locales) {
      for (const id of docIds) {
        const source = readSource(locale, id, folder);
        for (const [, slug] of source.matchAll(/\]\(\.\.\/([\w-]+)\//g)) {
          expect(isDocId(slug), `${locale}/${id} -> ${slug}`).toBe(true);
        }
        const glossary = readSource(locale, "glossary", folder);
        for (const [, anchor] of source.matchAll(/glossary\/#([\w-]+)\)/g)) {
          expect(glossary, `${locale}/${id} -> #${anchor}`).toContain(
            `id="${anchor}"`,
          );
        }
      }
    }
  });
});

describe("search", () => {
  const entries = (locale: "th" | "en") =>
    searchEntries(locale, (id) => readSource(locale, id, folder));

  it("เก็บข้อความจาก MDX โดยไม่มี markup", () => {
    expect(
      plainText(
        '<Step title="กด Record" fig="record">ไปที่ **Tests** [ลิงก์](../x/)</Step>\n```sh\nprobevia run\n```\n| a | b |\n---',
      ),
    ).toBe("กด Record ไปที่ Tests ลิงก์ probevia run a b");
    expect(
      plainText('<Faq q="คำถาม">ตอบ</Faq><Term id="x" name="HAR">ไฟล์</Term>'),
    ).toBe("คำถาม ตอบ HAR ไฟล์");
  });

  it("หาเจอทั้งภาษาไทยและ English", () => {
    expect(findPages(entries("th"), "data pool")[0]?.id).toBe("data");
    expect(findPages(entries("th"), "หูฟัง").length).toBeGreaterThan(0);
    expect(findPages(entries("en"), "allowlist")[0]?.id).toBe("mcp");
    expect(findPages(entries("en"), "JUnit")[0]?.id).toBe("ci");
    expect(findPages(entries("en"), "zzzz")).toEqual([]);
    expect(findPages(entries("en"), "  ")).toHaveLength(docIds.length);
  });

  it("ให้หน้าที่ชื่อตรงขึ้นก่อน", () => {
    const found = findPages(entries("en"), "glossary");
    expect(found[0]?.id).toBe("glossary");
    expect(normalise("ＡBC")).toBe("ａbc");
  });
});

describe("links and text", () => {
  it("สร้างลิงก์ของ docs และเว็บหลัก", () => {
    expect(docPath("th")).toBe("/th/");
    expect(docPath("en", "cli")).toBe("/en/cli/");
    expect(webPath("en", "home")).toMatch(/\/en\/$/);
    expect(webPath("th", "download")).toMatch(/\/th\/download\/$/);
    expect(navLinks("th").docs).toBe("/th/");
    expect(languageLinks("mcp")).toEqual({ th: "/th/mcp/", en: "/en/mcp/" });
    expect(languageLinks()).toEqual({ th: "/th/", en: "/en/" });
    expect(footerLinks("en").cli).toBe("/en/cli/");
    expect(contentFile("th", "faq")).toBe("apps/docs/content/th/faq.mdx");
    expect(contentFolder.endsWith("content")).toBe(true);
  });

  it("บอกเวลาอ่านและมีข้อความครบทั้งสองภาษา", () => {
    expect(docsText.th.readTime(3)).toBe("อ่าน 3 นาที");
    expect(docsText.en.readTime(3)).toBe("3 min read");
    expect(Object.keys(docsText.en)).toEqual(Object.keys(docsText.th));
  });
});

describe("params", () => {
  it("สร้างหน้าของทั้งสองภาษาและไม่รับภาษาอื่น", async () => {
    const { localeOf, staticLocales } = await import("../src/params");
    expect(staticLocales()).toEqual([{ locale: "th" }, { locale: "en" }]);
    expect(await localeOf({ params: Promise.resolve({ locale: "th" }) })).toBe(
      "th",
    );
    await expect(
      localeOf({ params: Promise.resolve({ locale: "de" }) }),
    ).rejects.toThrow();
  });
});
