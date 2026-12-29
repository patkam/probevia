import { z } from "zod";
import { nonEmptyString } from "./common.js";

const exact = z.boolean().optional().describe("ต้องตรงทั้งคำ");

const frame = z
  .union([nonEmptyString, z.array(nonEmptyString).min(1)])
  .optional()
  .describe("CSS selector ของ iframe ที่ element อยู่ ซ้อนกันได้โดยใส่เป็นรายการ");

export const locatorShapes = {
  role: {
    role: nonEmptyString.describe("ARIA role เช่น button, link, textbox"),
    name: nonEmptyString.optional().describe("ชื่อที่ผู้ใช้เห็น"),
    exact,
    frame,
  },
  text: { text: nonEmptyString.describe("ข้อความบนหน้าเว็บ"), exact, frame },
  label: { label: nonEmptyString.describe("label ของช่องกรอก"), exact, frame },
  placeholder: {
    placeholder: nonEmptyString.describe("placeholder ของช่องกรอก"),
    exact,
    frame,
  },
  testId: { testId: nonEmptyString.describe("ค่า data-testid"), frame },
  css: { css: nonEmptyString.describe("CSS selector"), frame },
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

const hasName = (locator: SimpleLocator): boolean =>
  "role" in locator
    ? locator.name !== undefined
    : !("testId" in locator || "css" in locator);

export function withNamedFallback(locator: Locator): Locator {
  const { fallback = [], ...main } = locator;
  if (!hasName(main as SimpleLocator)) return locator;
  const named = fallback.filter(hasName);
  return {
    ...main,
    ...(named.length > 0 ? { fallback: named } : {}),
  } as Locator;
}

export function describeLocator(locator: SimpleLocator): string {
  if ("role" in locator) {
    return locator.name ? `${locator.role} "${locator.name}"` : locator.role;
  }
  const [kind, value] = Object.entries(locator).find(
    ([key]) => !["exact", "fallback", "frame"].includes(key),
  ) as [string, string];
  return `${kind} "${value}"`;
}
