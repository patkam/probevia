import { expect, it } from "vitest";
import { describeLocator } from "../src/index.js";

it.each([
  [{ role: "button", name: "ซื้อ" }, 'button "ซื้อ"'],
  [{ role: "main" }, "main"],
  [{ exact: true, frame: "iframe", text: "ซื้อ" }, 'text "ซื้อ"'],
  [{ css: "#buy" }, 'css "#buy"'],
])("describes the locator %j", (locator, description) => {
  expect(describeLocator(locator)).toBe(description);
});
