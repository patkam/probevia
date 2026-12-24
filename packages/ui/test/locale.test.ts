import { describe, expect, it } from "vitest";
import {
  isLocale,
  languageKey,
  pickLocale,
  readSavedLocale,
  saveLocale,
  swapLocale,
} from "../src/locale";
import { baseUrl, docsUrl, repoFileUrl, webUrl } from "../src/site";

describe("locale", () => {
  it("รู้จักแค่ th และ en", () => {
    expect(isLocale("th")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it("ใช้ภาษาที่เคยเลือกก่อนภาษาของ browser", () => {
    expect(pickLocale("en", ["th-TH"])).toBe("en");
    expect(pickLocale(null, ["th-TH", "en"])).toBe("th");
    expect(pickLocale("xx", ["en-US"])).toBe("en");
    expect(pickLocale(null, [])).toBe("en");
  });

  it("สลับภาษาใน path โดยคงหน้าเดิม", () => {
    expect(swapLocale("/th/download/", "en")).toBe("/en/download/");
    expect(swapLocale("/en/", "th")).toBe("/th/");
    expect(swapLocale("/", "th")).toBe("/th/");
  });

  it("อ่านและเขียน localStorage โดยไม่พังเมื่อเครื่องไม่ยอม", () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    };
    saveLocale(storage, "en");
    expect(saved.get(languageKey)).toBe("en");
    expect(readSavedLocale(storage)).toBe("en");
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readSavedLocale(broken)).toBeNull();
    expect(() => saveLocale(broken, "th")).not.toThrow();
  });
});

describe("site", () => {
  it("ตัด / ท้าย URL และใช้ค่าเริ่มต้นเมื่อว่าง", () => {
    expect(baseUrl("https://docs.example.com/", "x")).toBe(
      "https://docs.example.com",
    );
    expect(baseUrl("  ", "http://localhost:3001")).toBe(
      "http://localhost:3001",
    );
    expect(baseUrl(undefined, "http://a/")).toBe("http://a");
  });

  it("ชี้ไฟล์ใน repo และมี URL ของสองเว็บ", () => {
    expect(repoFileUrl("LICENSE")).toBe(
      "https://github.com/patkam/probevia/blob/main/LICENSE",
    );
    expect(webUrl).toMatch(/^https?:\/\//);
    expect(docsUrl).toMatch(/^https?:\/\//);
  });
});
