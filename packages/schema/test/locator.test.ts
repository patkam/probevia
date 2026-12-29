import { expect, it } from "vitest";
import { describeLocator, withNamedFallback } from "../src/index.js";

it.each([
  [{ role: "button", name: "ซื้อ" }, 'button "ซื้อ"'],
  [{ role: "main" }, "main"],
  [{ exact: true, frame: "iframe", text: "ซื้อ" }, 'text "ซื้อ"'],
  [{ css: "#buy" }, 'css "#buy"'],
])("describes the locator %j", (locator, description) => {
  expect(describeLocator(locator)).toBe(description);
});

it("keeps only the ways that look for a name when the main one does", () => {
  const css = { css: "li:nth-of-type(1) > a" };
  const named = [{ role: "link", name: "หูฟัง" }, { label: "หูฟัง" }];
  const others = [css, { testId: "first" }, { role: "link" }];
  expect(
    withNamedFallback({ text: "หูฟัง", fallback: [...others, ...named] }),
  ).toEqual({ text: "หูฟัง", fallback: named });
  expect(withNamedFallback({ text: "หูฟัง", fallback: [css] })).toEqual({
    text: "หูฟัง",
  });
  const byId = { testId: "first", fallback: [css] };
  expect(withNamedFallback(byId)).toBe(byId);
});
