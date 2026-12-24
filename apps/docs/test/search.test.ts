import { languages } from "@probevia/ui";
import { expect, it } from "vitest";
import { pageNames } from "../src/pages";
import { search } from "../src/search";
import { buildSearchIndex } from "../src/search-index";

const indexes = {
  th: buildSearchIndex("th"),
  en: buildSearchIndex("en"),
};

const pagesFor = (language: "th" | "en", query: string) =>
  search(indexes[language], query).map(({ entry }) => entry.page);

it.each(languages)("covers every page in %s", (language) => {
  expect(new Set(indexes[language].map(({ page }) => page))).toEqual(
    new Set(pageNames),
  );
});

it("finds Thai words inside sentences without spaces", () => {
  expect(pagesFor("th", "อัดเทสต์")[0]).toBe("record");
  expect(pagesFor("th", "คูปอง")).toContain("data-pool");
  expect(pagesFor("th", "เข้าสู่ระบบ")).toContain("reuse");
});

it("finds English pages, steps, commands and tools", () => {
  expect(pagesFor("en", "quick START")[0]).toBe("quick-start");
  expect(pagesFor("en", "coupons")).toContain("data-pool");
  expect(pagesFor("en", "goto")[0]).toBe("steps");
  expect(pagesFor("en", "install-browsers")[0]).toBe("commands");
  expect(pagesFor("en", "save_test")[0]).toBe("tools");
  expect(pagesFor("en", "keepRuns")).toContain("config");
});

it("needs every word and shows the text around the first one", () => {
  expect(pagesFor("en", "zebra headphones")).toEqual([]);
  expect(search(indexes.en, "   ")).toEqual([]);
  const long = `${"before ".repeat(20)}needle ${"after ".repeat(20)}`;
  const entry = {
    page: "cli" as const,
    title: "CLI",
    heading: "",
    anchor: "",
    text: long,
  };
  const [found] = search([entry], "needle");
  expect(found?.excerpt).toMatch(/^….*needle.*…$/);
});
