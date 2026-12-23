import { z } from "zod";
import { browserSchema, durationSchema, nonEmptyString } from "./common.js";
import { variablesSchema } from "./test-file.js";

const captureMode = z.enum(["off", "always", "on-failure"]);

export const settingsSchema = z.strictObject({
  browser: browserSchema.optional(),
  timeout: durationSchema.optional().describe("เวลารอสูงสุดต่อ step"),
  retries: z.int().min(0).optional().describe("จำนวนครั้งที่ run ซ้ำเมื่อพัง"),
  capture: z
    .strictObject({
      screenshots: z.enum(["off", "every-step", "on-failure"]).optional(),
      video: captureMode.optional(),
      resolution: z
        .string()
        .regex(/^\d+x\d+$/, "ต้องเป็นแบบ 1280x720")
        .optional()
        .describe("ความละเอียด video เช่น 1280x720"),
      frameRate: z.int().min(1).max(60).optional(),
    })
    .optional(),
  network: z.boolean().optional().describe("บันทึก network ของการ run"),
  keepSession: z
    .union([z.literal(false), z.array(nonEmptyString)], {
      error: "ต้องเป็น false หรือรายการชื่อ reusable steps เช่น [login]",
    })
    .optional()
    .describe("reusable steps ที่ login ครั้งเดียวต่อการ run หรือ false เพื่อปิดทั้งหมด"),
  resultsDir: nonEmptyString.optional(),
  keepRuns: z
    .int()
    .min(1)
    .optional()
    .describe("จำนวนการ run ล่าสุดที่เก็บไว้ ที่เก่ากว่านั้นถูกลบ"),
});

const targetsSchema = z.record(
  nonEmptyString,
  z.strictObject({
    baseUrl: nonEmptyString.describe("เช่น https://example.com"),
  }),
);

export const environmentSchema = z.strictObject({
  targets: targetsSchema
    .optional()
    .describe("baseUrl ของแต่ละเว็บใน environment นี้"),
  variables: variablesSchema.optional(),
  settings: settingsSchema.optional(),
});

export const configSchema = z.strictObject({
  version: z.literal(1),
  name: nonEmptyString.describe("ชื่อ project"),
  targets: targetsSchema.optional().describe("เว็บเป้าหมายและ baseUrl เริ่มต้น"),
  defaultEnv: nonEmptyString.optional(),
  environments: z.record(nonEmptyString, environmentSchema).optional(),
  settings: settingsSchema.optional(),
  mcp: z
    .strictObject({
      allowlist: z.array(nonEmptyString).describe("โดเมนที่ AI สั่งได้"),
    })
    .optional(),
});

export type Settings = z.infer<typeof settingsSchema>;
export type Environment = z.infer<typeof environmentSchema>;
export type ProjectConfig = z.infer<typeof configSchema>;
