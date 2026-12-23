import { z } from "zod";
import { nonEmptyString } from "./common.js";

const exact = z.boolean().optional().describe("ต้องตรงทั้งคำ");

export const locatorShapes = {
  role: {
    role: nonEmptyString.describe("ARIA role เช่น button, link, textbox"),
    name: nonEmptyString.optional().describe("ชื่อที่ผู้ใช้เห็น"),
    exact,
  },
  text: { text: nonEmptyString.describe("ข้อความบนหน้าเว็บ"), exact },
  label: { label: nonEmptyString.describe("label ของช่องกรอก"), exact },
  placeholder: {
    placeholder: nonEmptyString.describe("placeholder ของช่องกรอก"),
    exact,
  },
  testId: { testId: nonEmptyString.describe("ค่า data-testid") },
  css: { css: nonEmptyString.describe("CSS selector") },
} as const;

export const simpleLocatorSchema = z.union([
  z.strictObject(locatorShapes.role),
  z.strictObject(locatorShapes.text),
  z.strictObject(locatorShapes.label),
  z.strictObject(locatorShapes.placeholder),
  z.strictObject(locatorShapes.testId),
  z.strictObject(locatorShapes.css),
]);

const fallback = z
  .array(simpleLocatorSchema)
  .min(1)
  .optional()
  .describe("locator สำรอง ลองตามลำดับเมื่อตัวหลักหาไม่เจอ");

export const locatorSchema = z.union([
  z.strictObject({ ...locatorShapes.role, fallback }),
  z.strictObject({ ...locatorShapes.text, fallback }),
  z.strictObject({ ...locatorShapes.label, fallback }),
  z.strictObject({ ...locatorShapes.placeholder, fallback }),
  z.strictObject({ ...locatorShapes.testId, fallback }),
  z.strictObject({ ...locatorShapes.css, fallback }),
]);

export const fallbackSchema = fallback;

export type SimpleLocator = z.infer<typeof simpleLocatorSchema>;
export type Locator = z.infer<typeof locatorSchema>;
