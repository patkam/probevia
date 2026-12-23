import { z } from "zod";
import { nonEmptyString } from "./common.js";
import { stepSchema } from "./steps.js";

export const variablesSchema = z.record(
  z.string().regex(/^[A-Za-z_]\w*$/),
  z.union([z.string(), z.number(), z.boolean()]),
);

export const testFileShape = {
  name: nonEmptyString.describe("ชื่อ test"),
  tags: z.array(nonEmptyString).optional().describe("ใช้เลือกด้วย --tag"),
  target: nonEmptyString
    .optional()
    .describe("ชื่อเว็บเป้าหมายใน probevia.config.yaml"),
  env: z
    .array(nonEmptyString)
    .min(1)
    .optional()
    .describe("run เฉพาะเมื่อเลือก environment เหล่านี้"),
  variables: variablesSchema.optional().describe("ค่าที่เรียกใน step ด้วย ${ชื่อ}"),
};

export const testFileSchema = z.strictObject({
  ...testFileShape,
  steps: z.array(stepSchema).min(1),
});

export type TestFile = z.infer<typeof testFileSchema>;
