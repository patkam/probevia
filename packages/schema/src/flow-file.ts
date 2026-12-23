import { z } from "zod";
import { nonEmptyString, scalarSchema, variableNameSchema } from "./common.js";
import { stepSchema } from "./steps.js";

export const flowFileShape = {
  name: nonEmptyString.describe("ชื่อที่แสดงในผลการ run"),
  params: z
    .record(variableNameSchema, scalarSchema.nullable())
    .optional()
    .describe("ค่าที่รับจาก with ใส่ค่าเริ่มต้นได้ ถ้าเว้นว่างผู้เรียกต้องส่ง"),
  keepSession: z
    .boolean()
    .optional()
    .describe("login ครั้งเดียวต่อการ run แล้วให้ test ต่อไปใช้ session เดิม"),
};

export const flowFileSchema = z.strictObject({
  ...flowFileShape,
  steps: z.array(stepSchema).min(1),
});

export type FlowFile = z.infer<typeof flowFileSchema>;
