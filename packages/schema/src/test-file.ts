import { z } from "zod";
import {
  browserSchema,
  nonEmptyString,
  scalarSchema,
  variableNameSchema,
} from "./common.js";
import { stepSchema } from "./steps.js";

export const variablesSchema = z.record(variableNameSchema, scalarSchema);

export const dataSourceSchema = z.strictObject({
  file: nonEmptyString.describe("ไฟล์ .csv หรือ .xlsx นับจากโฟลเดอร์หลักของโปรเจกต์"),
  sheet: nonEmptyString
    .optional()
    .describe("ชื่อ sheet ของไฟล์ .xlsx ถ้าไม่ใส่จะใช้ sheet แรก"),
});

export const testMockviaSchema = z.union(
  [z.literal("off"), z.strictObject({ resetState: z.boolean() })],
  { error: "ต้องเป็น off หรือ { resetState: false }" },
);

export type DataSource = z.infer<typeof dataSourceSchema>;

export const testFileShape = {
  name: nonEmptyString.describe("ชื่อเทสต์"),
  createdBy: z.literal("mcp").optional().describe("เทสต์ที่ AI สร้างผ่าน MCP"),
  needsReview: z.boolean().optional().describe("true คือยังรอคนตรวจ"),
  tags: z.array(nonEmptyString).optional().describe("ใช้เลือกด้วย --tag"),
  target: nonEmptyString
    .optional()
    .describe("ชื่อเว็บเป้าหมายใน probevia.config.yaml"),
  env: z
    .array(nonEmptyString)
    .min(1)
    .optional()
    .describe("รันเฉพาะเมื่อเลือก environment เหล่านี้"),
  browsers: z
    .array(browserSchema)
    .min(1)
    .refine((names) => new Set(names).size === names.length, "มี browser ซ้ำกัน")
    .meta({ uniqueItems: true })
    .optional()
    .describe("รันเทสต์นี้ครั้งละหนึ่ง browser ตามรายการ"),
  mockvia: testMockviaSchema
    .optional()
    .describe("off คือเทสต์นี้ไม่ใช้ Mockvia หรือ resetState: false เพื่อไม่ล้าง state"),
  beforeEach: z
    .array(stepSchema)
    .min(1)
    .optional()
    .describe("step ที่รันก่อนทุกเทสต์ในไฟล์"),
  afterEach: z
    .array(stepSchema)
    .min(1)
    .optional()
    .describe("step ที่รันหลังทุกเทสต์ในไฟล์ แม้เทสต์พัง"),
  variables: variablesSchema.optional().describe("ค่าที่ใช้ใน step ด้วย ${ชื่อ}"),
  data: z
    .union([nonEmptyString, dataSourceSchema])
    .optional()
    .describe("ตารางข้อมูลทดสอบ รันหนึ่งครั้งต่อหนึ่งแถว โดยใช้ชื่อคอลัมน์เป็นชื่อตัวแปร"),
};

export const testFileSchema = z.strictObject({
  ...testFileShape,
  steps: z.array(stepSchema).min(1),
});

export type TestFile = z.infer<typeof testFileSchema>;
