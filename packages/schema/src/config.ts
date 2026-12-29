import { z } from "zod";
import {
  browserSchema,
  durationSchema,
  nonEmptyString,
  poolNameSchema,
  variableNameSchema,
} from "./common.js";
import { variablesSchema } from "./test-file.js";

export const captureModeSchema = z.enum(["off", "always", "on-failure"]);

export const settingsSchema = z.strictObject({
  browser: browserSchema
    .optional()
    .describe("ถ้าไม่ใส่จะใช้ Chrome หรือ Edge ที่ติดตั้งในเครื่อง"),
  timeout: durationSchema.optional().describe("เวลารอสูงสุดต่อ step"),
  retries: z.int().min(0).optional().describe("จำนวนครั้งที่รันซ้ำเมื่อพัง"),
  capture: z
    .strictObject({
      screenshots: z.enum(["off", "every-step", "on-failure"]).optional(),
      video: captureModeSchema.optional(),
      resolution: z
        .string()
        .regex(
          /^(window|\d{1,3}[02468]x\d{1,3}[02468])$/,
          "ต้องเป็น window หรือเลขคู่แบบ 1280x720",
        )
        .optional()
        .describe("ความละเอียดวิดีโอ เช่น 1280x720 หรือ window เพื่อใช้ขนาดหน้าต่าง"),
      frameRate: z
        .int()
        .min(1)
        .max(60)
        .optional()
        .describe("จำนวนภาพต่อวินาทีของวิดีโอ"),
      fullPage: z
        .boolean()
        .optional()
        .describe("ภาพหน้าจออัตโนมัติถ่ายทั้งหน้า ไม่ใช่แค่ส่วนที่เห็น"),
    })
    .optional(),
  network: z.boolean().optional().describe("บันทึก network ของการรัน"),
  storage: z
    .boolean()
    .optional()
    .describe("บันทึกค่า storage และ cookie หลังแต่ละ step"),
  keepSession: z
    .union([z.literal(false), z.array(nonEmptyString)], {
      error: "ต้องเป็น false หรือรายการชื่อ reusable steps เช่น [login]",
    })
    .optional()
    .describe("ขั้นตอนใช้ซ้ำที่เข้าสู่ระบบครั้งเดียวต่อการรัน หรือ false เพื่อปิดทั้งหมด"),
  resultsDir: nonEmptyString.optional(),
  keepRuns: z
    .int()
    .min(1)
    .optional()
    .describe("จำนวนผลการรันล่าสุดที่เก็บไว้ ผลที่เก่ากว่านั้นจะถูกลบ"),
});

export const allowedDomain =
  /^(\*\.)?(\[[\da-f:.]+\]|[^\s/:*?#@[\]]+)(:\d+)?$/i;

const targetsSchema = z.record(
  nonEmptyString,
  z.strictObject({
    baseUrl: nonEmptyString.describe("เช่น https://example.com"),
  }),
);

export const interceptPattern = /^(https?:\/\/|\*)/i;

export const mockviaTokenPattern = /^\$\{env\.([A-Za-z_]\w*)\}$/;

const thisComputer = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;

export function isOnThisComputer(url: string): boolean {
  return URL.canParse(url) && thisComputer.test(new URL(url).hostname);
}

export const mockviaSchema = z.strictObject({
  enabled: z.boolean().optional().describe("false คือไม่ใช้ Mockvia ไม่ใส่คือ true"),
  url: nonEmptyString
    .optional()
    .describe("control API ของ Mockvia ไม่ใส่คือ http://127.0.0.1:4100"),
  token: z
    .string()
    .regex(
      mockviaTokenPattern,
      "ต้องอ่านจาก environment variable เช่น ${env.MOCKVIA_TOKEN} ห้ามใส่ token ลงในไฟล์นี้",
    )
    .optional()
    .describe("token ของ Mockvia ที่ deploy ไว้ เช่น ${env.MOCKVIA_TOKEN}"),
  intercept: z
    .array(nonEmptyString)
    .optional()
    .describe(
      "URL ที่ส่งไป Mockvia แทนเว็บจริง เช่น https://api.example.com/** หรือ **/login",
    ),
  strict: z
    .boolean()
    .optional()
    .describe("true คือเทสต์พังเมื่อ URL ใน intercept ไม่มี mock ไม่ใส่คือส่งต่อไปเว็บจริง"),
  resetState: z
    .boolean()
    .optional()
    .describe("false คือไม่ล้าง state ของ Mockvia ก่อนแต่ละเทสต์ ไม่ใส่คือ true"),
});

export const environmentSchema = z.strictObject({
  targets: targetsSchema
    .optional()
    .describe("baseUrl ของแต่ละเว็บใน environment นี้"),
  variables: variablesSchema.optional(),
  settings: settingsSchema.optional(),
  mockvia: mockviaSchema
    .optional()
    .describe("ค่าที่ต่างจาก mockvia ของโปรเจกต์ใน environment นี้"),
});

export const poolSettingsSchema = z.strictObject({
  secret: z
    .array(variableNameSchema)
    .optional()
    .describe("คอลัมน์ที่เป็นค่าลับเพิ่มเติม นอกจากคอลัมน์ที่รู้ได้จากชื่อ เช่น password"),
  warnAt: z.int().min(0).optional().describe("เตือนเมื่อแถวว่างเหลือไม่เกินจำนวนนี้"),
});

export const configSchema = z.strictObject({
  version: z.literal(1),
  name: nonEmptyString.describe("ชื่อโปรเจกต์"),
  targets: targetsSchema.optional().describe("เว็บเป้าหมายและ baseUrl เริ่มต้น"),
  defaultEnv: nonEmptyString.optional(),
  environments: z.record(nonEmptyString, environmentSchema).optional(),
  settings: settingsSchema.optional(),
  pools: z
    .record(poolNameSchema, poolSettingsSchema)
    .optional()
    .describe("การตั้งค่าของข้อมูลใช้ครั้งเดียวใน pools/"),
  mockvia: mockviaSchema
    .optional()
    .describe("ใช้ mock จาก Mockvia แทน API จริงระหว่างรันเทสต์"),
  mcp: z
    .strictObject({
      enabled: z
        .boolean()
        .optional()
        .describe("false คือ MCP server ไม่ทำตามคำสั่งของ AI ไม่ใส่คือ true"),
      allowlist: z
        .array(
          z
            .string()
            .regex(
              allowedDomain,
              "ต้องเป็นโดเมน เช่น shop.example.com, *.staging.example.com หรือ localhost:3000",
            ),
        )
        .optional()
        .describe("โดเมนที่ AI สั่งได้ ไม่ใส่คือโดเมนของ targets"),
      allowAddTargets: z
        .boolean()
        .optional()
        .describe("ให้เว็บเป้าหมายที่ AI เพิ่มเข้า allowlist ทันที"),
    })
    .optional(),
});

export type CaptureMode = z.infer<typeof captureModeSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type MockviaSettings = z.infer<typeof mockviaSchema>;
export type PoolSettings = z.infer<typeof poolSettingsSchema>;
export type Environment = z.infer<typeof environmentSchema>;
export type ProjectConfig = z.infer<typeof configSchema>;
