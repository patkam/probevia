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
  file: nonEmptyString.describe("ไฟล์ .csv หรือ .xlsx จากรากของ project"),
  sheet: nonEmptyString
    .optional()
    .describe("ชื่อ sheet ของไฟล์ .xlsx ไม่ใส่คือ sheet แรก"),
});

export type DataSource = z.infer<typeof dataSourceSchema>;

export const testFileShape = {
  name: nonEmptyString.describe("ชื่อ test"),
  createdBy: z.literal("mcp").optional().describe("test ที่ AI สร้างผ่าน MCP"),
  needsReview: z.boolean().optional().describe("true คือยังรอคนตรวจ"),
  tags: z.array(nonEmptyString).optional().describe("ใช้เลือกด้วย --tag"),
  target: nonEmptyString
    .optional()
    .describe("ชื่อเว็บเป้าหมายใน probevia.config.yaml"),
  env: z
    .array(nonEmptyString)
    .min(1)
    .optional()
    .describe("run เฉพาะเมื่อเลือก environment เหล่านี้"),
  browsers: z
    .array(browserSchema)
    .min(1)
    .refine((names) => new Set(names).size === names.length, "มี browser ซ้ำกัน")
    .meta({ uniqueItems: true })
    .optional()
    .describe("run test นี้ครั้งละหนึ่ง browser ตามรายการ"),
  beforeEach: z
    .array(stepSchema)
    .min(1)
    .optional()
    .describe("step ที่ run ก่อนทุก test ในไฟล์"),
  afterEach: z
    .array(stepSchema)
    .min(1)
    .optional()
    .describe("step ที่ run หลังทุก test ในไฟล์ แม้ test พัง"),
  variables: variablesSchema.optional().describe("ค่าที่เรียกใน step ด้วย ${ชื่อ}"),
  data: z
    .union([nonEmptyString, dataSourceSchema])
    .optional()
    .describe("ตารางข้อมูลทดสอบ run หนึ่งครั้งต่อหนึ่งแถว ชื่อคอลัมน์คือชื่อ variable"),
};

export const testFileSchema = z.strictObject({
  ...testFileShape,
  steps: z.array(stepSchema).min(1),
});

export type TestFile = z.infer<typeof testFileSchema>;
