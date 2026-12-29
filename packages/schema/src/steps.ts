import { z } from "zod";
import {
  durationSchema,
  nonEmptyString,
  type Scalar,
  scalarSchema,
  variableNameSchema,
} from "./common.js";
import { fallbackSchema, locatorSchema, locatorShapes } from "./locator.js";

const textMatcher = z.union([
  z.string(),
  z.strictObject({ equals: z.string() }),
  z.strictObject({ contains: nonEmptyString }),
]);

const urlMatcher = z.union([
  nonEmptyString,
  z.strictObject({ equals: nonEmptyString }),
  z.strictObject({ contains: nonEmptyString }),
  z.strictObject({ matches: nonEmptyString.describe("regular expression") }),
]);

const countMatcher = z.union([
  z.int().min(0),
  z
    .strictObject({
      min: z.int().min(0).optional(),
      max: z.int().min(0).optional(),
    })
    .refine((count) => count.min !== undefined || count.max !== undefined, {
      message: "ต้องมี min หรือ max",
    }),
]);

const presence = {
  visible: z.literal(true).optional(),
  hidden: z.literal(true).optional(),
  count: countMatcher.optional(),
  fallback: fallbackSchema,
};

const elementChecks = {
  ...presence,
  text: textMatcher.optional(),
  value: textMatcher.optional(),
};

export const expectSchema = z.union([
  z.strictObject({ url: urlMatcher }),
  z.strictObject({ ...locatorShapes.text, ...presence }),
  z.strictObject({ ...locatorShapes.role, ...elementChecks }),
  z.strictObject({ ...locatorShapes.label, ...elementChecks }),
  z.strictObject({ ...locatorShapes.placeholder, ...elementChecks }),
  z.strictObject({ ...locatorShapes.testId, ...elementChecks }),
  z.strictObject({ ...locatorShapes.css, ...elementChecks }),
]);

const storageType = z.enum(["localStorage", "sessionStorage", "cookie"]);

const webStorageType = storageType.exclude(["cookie"]);

const storageSchema = z.union([
  z.strictObject({
    type: webStorageType,
    key: nonEmptyString,
    value: z.string(),
    set: z.literal(true),
  }),
  z.strictObject({
    type: storageType.extract(["cookie"]),
    key: nonEmptyString,
    value: z.string(),
    set: z.literal(true),
    domain: nonEmptyString.optional(),
    path: nonEmptyString.optional(),
    httpOnly: z.boolean().optional(),
    secure: z.boolean().optional(),
  }),
  z.strictObject({
    type: storageType,
    key: nonEmptyString,
    expect: z.union([
      z.strictObject({ equals: z.string() }),
      z.strictObject({ contains: nonEmptyString }),
      z.strictObject({ exists: z.boolean() }),
    ]),
  }),
  z.strictObject({
    type: storageType,
    key: nonEmptyString,
    remove: z.literal(true),
  }),
  z.strictObject({ type: storageType, clear: z.literal(true) }),
]);

const fileChecksSchema = z
  .strictObject({
    exists: z.boolean().optional().describe("false คือต้องไม่มีไฟล์นี้"),
    sizeMin: z.int().min(0).optional().describe("ขนาดเล็กสุดเป็น byte"),
    sizeMax: z.int().min(0).optional().describe("ขนาดใหญ่สุดเป็น byte"),
    contains: nonEmptyString.optional().describe("ข้อความที่ต้องมีในไฟล์"),
    sha256: nonEmptyString.optional(),
  })
  .refine((checks) => Object.keys(checks).length > 0, {
    message: "ต้องมี exists, sizeMin, sizeMax, contains หรือ sha256",
  })
  .refine(
    (checks) => checks.exists !== false || Object.keys(checks).length === 1,
    { message: "exists: false ใช้คู่กับการตรวจอื่นไม่ได้" },
  )
  .refine(
    ({ sizeMin = 0, sizeMax = Number.POSITIVE_INFINITY }) => sizeMin <= sizeMax,
    { message: "sizeMin ต้องไม่เกิน sizeMax" },
  );

const dialogAnswer = z
  .enum(["accept", "dismiss"])
  .describe("accept คือกดตกลง dismiss คือกดยกเลิก");

const dialogSchema = z.union([
  dialogAnswer,
  z
    .strictObject({
      answer: dialogAnswer,
      text: z
        .string()
        .optional()
        .describe("ข้อความที่กรอกในกล่องก่อนกดตกลง ใช้กับ prompt"),
      message: textMatcher.optional().describe("ข้อความที่ต้องเห็นในกล่อง"),
    })
    .refine(({ answer, text }) => answer === "accept" || text === undefined, {
      message: "text ใช้ได้เมื่อ answer เป็น accept",
      path: ["text"],
    }),
]);

function isPattern(pattern: string): boolean {
  try {
    return new RegExp(pattern, "u") !== undefined;
  } catch {
    return false;
  }
}

const readSchema = z.strictObject({
  from: locatorSchema,
  saveAs: variableNameSchema.describe("เก็บค่าเป็นตัวแปรชื่อนี้"),
  match: nonEmptyString
    .refine(isPattern, { message: "regular expression นี้เขียนไม่ถูก" })
    .optional()
    .describe(
      "regular expression ของส่วนที่ต้องการ เช่น [0-9]+ ถ้ามีวงเล็บจะเก็บเฉพาะในวงเล็บแรก",
    ),
});

const keySchema = nonEmptyString.regex(
  /^(?!(?:.*\+)?(?:[Cc]trl|CTRL|[Cc]md|CMD|[Cc]ommand|[Oo]ption|[Ww]in)(?:\+|$))/,
  "ใช้ชื่อปุ่ม Control, Meta, Alt หรือ ControlOrMeta (Ctrl บน Windows และ Cmd บน macOS)",
);

const oneOrMany = z.union([nonEmptyString, z.array(nonEmptyString).min(1)]);

const mockSchema = z.union([
  z.strictObject({
    route: nonEmptyString.describe("id ของ mock ใน Mockvia"),
    response: nonEmptyString.describe("id ของ response ใน mock นี้"),
  }),
  z.strictObject({
    preset: nonEmptyString.describe("ชื่อ preset ใน Mockvia"),
  }),
]);

const expectMockSchema = z.strictObject({
  route: nonEmptyString.describe("id ของ mock ใน Mockvia"),
  response: nonEmptyString.optional().describe("response ที่ต้องได้"),
  matcher: nonEmptyString.optional().describe("matcher ที่ต้องตรง"),
  body: z
    .record(nonEmptyString, z.json())
    .optional()
    .describe("field ของ body ที่ต้องส่ง field อื่นไม่นำมาคิด"),
  query: z
    .record(nonEmptyString, scalarSchema)
    .optional()
    .describe("query ที่ต้องส่ง ตัวอื่นไม่นำมาคิด"),
  times: z
    .int()
    .min(0)
    .optional()
    .describe("จำนวน request ที่ต้องตรงพอดี ไม่ใส่คืออย่างน้อย 1"),
});

export const stepActionSchemas = {
  goto: nonEmptyString.describe("เปิดหน้าเว็บ ใส่ path หรือ URL เต็ม"),
  click: locatorSchema.describe("คลิก element"),
  doubleClick: locatorSchema.describe("ดับเบิลคลิก element"),
  type: z
    .strictObject({ into: locatorSchema, text: z.string() })
    .describe("พิมพ์ข้อความลงในช่อง"),
  press: z
    .union([
      keySchema,
      z.strictObject({ key: keySchema, into: locatorSchema.optional() }),
    ])
    .describe("กดปุ่มคีย์บอร์ด เช่น Enter หรือ Control+A"),
  select: z
    .strictObject({ from: locatorSchema, option: oneOrMany })
    .describe("เลือกค่าใน dropdown"),
  hover: locatorSchema.describe("เลื่อนเมาส์ไปที่ element"),
  upload: z
    .strictObject({ into: locatorSchema, files: oneOrMany })
    .describe("เลือกไฟล์ลงในช่อง upload"),
  dialog: dialogSchema.describe(
    "ตอบกล่องข้อความของ browser ที่ step ถัดไปเปิด เช่น ยืนยันการลบ",
  ),
  tab: z
    .union([z.int().min(1), z.literal("close")])
    .describe("ทำ step ต่อในแท็บนี้ นับ 1 จากแท็บแรกที่เปิด หรือ close เพื่อปิดแท็บปัจจุบัน"),
  read: readSchema.describe("เก็บข้อความหรือค่าในช่องเป็นตัวแปรให้ step ถัดไปใช้"),
  expect: expectSchema.describe("ตรวจผลบนหน้าเว็บ"),
  wait: z
    .union([
      durationSchema,
      z.strictObject({
        for: locatorSchema,
        state: z.enum(["visible", "hidden"]).optional(),
      }),
    ])
    .describe("รอตามเวลา หรือรอ element"),
  screenshot: z
    .union([
      nonEmptyString,
      z.strictObject({
        name: nonEmptyString,
        area: z.enum(["page", "fullPage"]).optional(),
      }),
      z.strictObject({
        name: nonEmptyString,
        area: z.literal("element"),
        element: locatorSchema,
      }),
    ])
    .describe("ถ่ายภาพหน้าเว็บ"),
  storage: storageSchema.describe(
    "ตั้งค่า ตรวจค่า หรือลบค่าใน localStorage, sessionStorage และ cookie",
  ),
  mock: mockSchema.describe("ให้ Mockvia ตอบด้วย response หรือ preset นี้จนจบเทสต์"),
  expectMock: expectMockSchema.describe("ตรวจว่ามี request ถึง mock นี้ของ Mockvia"),
  use: nonEmptyString.describe(
    "เรียกขั้นตอนใช้ซ้ำด้วยชื่อไฟล์ เช่น login คือ flows/login.flow.yaml",
  ),
  download: nonEmptyString.describe(
    "รอไฟล์ที่ดาวน์โหลดจาก step ก่อนหน้า แล้วเก็บด้วยชื่อนี้ เช่น report.csv",
  ),
  file: z
    .strictObject({
      path: nonEmptyString.describe(
        "path นับจากโฟลเดอร์หลักของโปรเจกต์ หรือ ${lastDownload}",
      ),
      expect: fileChecksSchema,
    })
    .describe("ตรวจไฟล์ เช่น ไฟล์ที่ดาวน์โหลด"),
  shell: z
    .strictObject({
      run: nonEmptyString,
      cwd: nonEmptyString
        .optional()
        .describe("โฟลเดอร์ที่ใช้รันคำสั่ง นับจากโฟลเดอร์หลักของโปรเจกต์"),
      expectExitCode: z.int().min(0).optional().describe("ถ้าไม่ใส่จะใช้ 0"),
      saveAs: variableNameSchema
        .optional()
        .describe("เก็บข้อความใน stdout เป็นตัวแปรชื่อนี้"),
    })
    .describe("รันคำสั่ง shell"),
} as const;

export type StepName = keyof typeof stepActionSchemas;

export type StepActions = {
  [Name in StepName]: z.infer<(typeof stepActionSchemas)[Name]>;
};

export const stepNames = Object.keys(stepActionSchemas) as StepName[];

export const stepTimeoutSchema = durationSchema
  .optional()
  .describe("เวลารอสูงสุดของ step นี้ เช่น 5s");

export const stepOptionSchemas = {
  timeout: stepTimeoutSchema,
  enabled: z
    .boolean()
    .optional()
    .describe("false คือข้าม step นี้ตอนรัน แต่ยังเก็บไว้ในไฟล์"),
  thumbnail: nonEmptyString
    .optional()
    .describe(
      "path ของภาพขนาดเล็กของ element นับจากโฟลเดอร์หลักของโปรเจกต์ แอปใส่ให้ตอนอัด",
    ),
} as const;

export const useWithSchema = z
  .record(z.string(), scalarSchema)
  .optional()
  .describe("ค่าที่ส่งให้ขั้นตอนใช้ซ้ำ");

type StepOptions<Name extends StepName> = {
  timeout?: string;
  enabled?: boolean;
  thumbnail?: string;
} & (Name extends "use" ? { with?: Record<string, Scalar> } : unknown);

export type StepOf<Name extends StepName> = {
  [Key in Name]: StepActions[Name];
} & StepOptions<Name>;

export type Step = { [Name in StepName]: StepOf<Name> }[StepName];

const stepObjects = stepNames.map((name) =>
  z.strictObject({
    [name]: stepActionSchemas[name],
    ...stepOptionSchemas,
    ...(name === "use" ? { with: useWithSchema } : {}),
  }),
);

export const stepSchema = z.union(stepObjects) as unknown as z.ZodType<Step>;

export function isEnabled({ enabled }: Step): boolean {
  return enabled !== false;
}

export function stepNameOf(step: Step): StepName {
  return stepNames.find((name) => name in step) as StepName;
}
