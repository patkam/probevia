import { z } from "zod";
import { browserSchema, nonEmptyString } from "./common.js";
import { captureModeSchema } from "./config.js";

const durationMs = z.number().min(0);
const finalStatus = z.enum(["passed", "failed"]);

export const screenshotReportSchema = z.strictObject({
  name: z.string(),
  path: nonEmptyString.describe("path จากโฟลเดอร์ของการ run"),
  automatic: z.boolean().describe("false เมื่อมาจาก step screenshot"),
});

export const downloadReportSchema = z.strictObject({
  name: z.string(),
  path: nonEmptyString.describe("path จากโฟลเดอร์ของการ run"),
  size: z.int().min(0).describe("ขนาดเป็น byte"),
});

export const savedValueSchema = z.strictObject({
  name: nonEmptyString.describe("ชื่อตัวแปร"),
  value: z.string().describe("ค่าลับถูกปิดไว้"),
});

export const commandOutputSchema = z.strictObject({
  exitCode: z.int().optional().describe("ไม่มีเมื่อคำสั่งถูกปิดก่อนจบ"),
  stdout: z.string().describe("เฉพาะช่วงท้ายถ้ายาวมาก"),
  stderr: z.string().describe("เฉพาะช่วงท้ายถ้ายาวมาก"),
});

export const stepCallSchema = z.strictObject({
  flow: nonEmptyString.describe("ชื่อที่ใช้ใน step use"),
  name: z.string(),
  file: nonEmptyString.describe("ไฟล์ที่มี step use จากราก project"),
  line: z.int().min(1),
  column: z.int().min(1),
});

export const storageChangeSchema = z.strictObject({
  type: z.enum(["localStorage", "sessionStorage", "cookie"]),
  key: z.string(),
  change: z.enum(["added", "changed", "removed"]),
  value: z.string().optional().describe("ไม่มีเมื่อค่าถูกลบ"),
  scope: z
    .string()
    .optional()
    .describe("domain และ path ของ cookie เช่น example.com/"),
  httpOnly: z.literal(true).optional(),
});

export const stepStorageSchema = z.strictObject({
  origin: nonEmptyString.describe("เว็บที่เปิดอยู่หลังจบ step"),
  changes: z
    .array(storageChangeSchema)
    .describe("ค่าที่ต่างจากครั้งก่อนที่อ่าน origin นี้"),
});

export const stepProblemSchema = z.strictObject({
  kind: z
    .enum([
      "notFound",
      "severalFound",
      "blocked",
      "stillVisible",
      "text",
      "value",
      "count",
      "url",
      "storage",
      "dialog",
      "unreachable",
      "timeout",
    ])
    .describe("ชนิดของปัญหา ใช้บอกสาเหตุที่น่าจะเป็น"),
  expected: z.string().optional(),
  actual: z.string().optional().describe("ไม่มีเมื่อไม่พบค่า"),
});

export const stepReportSchema = z.strictObject({
  description: z.string(),
  step: z
    .looseObject({})
    .optional()
    .describe("step ที่ run จริงหลังแทนตัวแปร ค่าลับถูกปิดไว้"),
  phase: z
    .enum(["beforeEach", "afterEach"])
    .optional()
    .describe("ไม่มีเมื่อเป็น step ของ test เอง"),
  file: nonEmptyString
    .optional()
    .describe("ไฟล์ของ reusable steps ไม่มีเมื่อ step อยู่ใน test file"),
  calls: z
    .array(stepCallSchema)
    .min(1)
    .optional()
    .describe("step use ที่พามาถึง step นี้ เริ่มจากใน test file"),
  line: z.int().min(1),
  column: z.int().min(1),
  status: z.enum(["passed", "failed", "skipped"]),
  durationMs,
  reusedSession: z
    .literal(true)
    .optional()
    .describe("ข้ามเพราะใช้ session ที่ login ไว้แล้ว"),
  error: z.string().optional(),
  problem: stepProblemSchema.optional(),
  usedFallback: z.string().optional(),
  screenshots: z.array(screenshotReportSchema),
  screenshotError: z.string().optional(),
  videoTimeMs: z
    .number()
    .min(0)
    .optional()
    .describe("เวลาเริ่มของ step ใน video ของ test"),
  storage: stepStorageSchema.optional(),
  downloads: z.array(downloadReportSchema).min(1).optional(),
  saved: savedValueSchema.optional().describe("ค่าที่ step read เก็บจากหน้าเว็บ"),
  output: commandOutputSchema.optional().describe("ผลของ step shell"),
});

export const videoReportSchema = z.strictObject({
  path: nonEmptyString.describe("path จากโฟลเดอร์ของการ run"),
});

export const networkReportSchema = z.strictObject({
  har: nonEmptyString.describe("path ของไฟล์ HAR จากโฟลเดอร์ของการ run"),
  script: nonEmptyString.describe("HAR เดียวกันในไฟล์ที่ report.html อ่านได้"),
  requests: z.int().min(0),
  failed: z.int().min(0).describe("status 4xx, 5xx และที่ต่อไม่สำเร็จ"),
  bytes: z.number().min(0).describe("ขนาด response body รวม"),
});

export const sessionReportSchema = z.strictObject({
  flow: nonEmptyString.describe("reusable steps ที่ login"),
  state: z
    .enum(["created", "reused", "renewed"])
    .describe(
      "login ครั้งแรก, ใช้ session เดิม หรือ login ใหม่เพราะ session เดิมใช้ไม่ได้",
    ),
});

const errorPositionSchema = z.strictObject({
  file: nonEmptyString,
  line: z.int().min(1),
  column: z.int().min(1),
});

export const attemptReportSchema = z.strictObject({
  status: finalStatus,
  startedAt: z.iso.datetime(),
  durationMs,
  error: z.string().optional(),
  errorAt: errorPositionSchema.optional(),
});

export const poolUseSchema = z.strictObject({
  pool: nonEmptyString,
  row: z.int().min(1).describe("ลำดับของแถวในไฟล์ CSV ตอนที่ run ไม่นับหัวตาราง"),
  values: z
    .record(z.string(), z.string())
    .describe("ค่าในแถว ไม่รวมคอลัมน์ที่เป็นค่าลับ"),
});

export const dataRowSchema = z.strictObject({
  number: z.int().min(1).describe("ลำดับแถว ไม่นับหัวตาราง"),
  label: z.string().describe("ค่าแรกของแถว ใช้เรียกแถวใน report"),
  file: nonEmptyString.describe("ไฟล์ข้อมูลทดสอบจากราก project"),
  line: z.int().min(1).describe("บรรทัดในไฟล์"),
});

export const mockedRequestSchema = z.strictObject({
  method: nonEmptyString,
  url: nonEmptyString,
  mock: nonEmptyString.optional().describe("ไม่มีเมื่อไม่มี mock ของ request นี้"),
  by: z
    .enum(["matcher", "default", "override", "proxy", "none"])
    .describe(
      "สิ่งที่เลือก response, proxy คือ Mockvia ส่งต่อ, none คือไม่มี mock หรือ matcher ที่ตรง",
    ),
  matcher: nonEmptyString.optional(),
  response: nonEmptyString.optional(),
  status: z.int().optional().describe("ไม่มีเมื่อ mock ไม่ตอบ"),
  durationMs: durationMs.optional(),
  stale: z
    .literal(true)
    .optional()
    .describe("ผลตรวจล่าสุดของ Mockvia บอกว่า response นี้ไม่ตรงกับ API จริงแล้ว"),
});

export const appliedMockSchema = z.union([
  z.strictObject({ preset: nonEmptyString }),
  z.strictObject({ route: nonEmptyString, response: nonEmptyString }),
]);

export const mockUseSchema = z.strictObject({
  applied: z.array(appliedMockSchema).describe("สิ่งที่ step mock ตั้งไว้ ตามลำดับ"),
  requests: z.array(mockedRequestSchema),
});

const usedResponseShape = {
  response: nonEmptyString,
  status: z.int().optional(),
  count: z.int().min(0).describe("จำนวน request"),
};

export const mockCoverageSchema = z.strictObject({
  partial: z
    .literal(true)
    .optional()
    .describe("มีเมื่อ run แค่บาง test จึงนับเฉพาะ test เหล่านั้น"),
  used: z.int().min(0),
  total: z.int().min(0).describe("จำนวน matcher และ default ของทุก mock"),
  mocks: z.array(
    z.strictObject({
      mock: nonEmptyString,
      method: nonEmptyString,
      url: nonEmptyString,
      wires: z
        .array(
          z.strictObject({
            matcher: nonEmptyString
              .optional()
              .describe("ไม่มีเมื่อเป็น default response"),
            ...usedResponseShape,
          }),
        )
        .describe("ทางที่ mock เลือก response ได้"),
      overrides: z
        .array(z.strictObject(usedResponseShape))
        .describe("response ที่ได้จาก step mock ไม่นับเป็น coverage"),
    }),
  ),
});

export const mockviaReportSchema = z.strictObject({
  project: z.string(),
  coverage: mockCoverageSchema,
});

export const testReportSchema = z.strictObject({
  file: nonEmptyString.describe("path จากราก project"),
  name: z.string(),
  tags: z.array(z.string()),
  browser: browserSchema,
  browserVersion: z.string().optional(),
  row: dataRowSchema.optional().describe("แถวของข้อมูลทดสอบ มีเมื่อ test ใช้ data"),
  status: finalStatus,
  startedAt: z.iso.datetime(),
  durationMs,
  error: z.string().optional(),
  flaky: z.literal(true).optional().describe("พังก่อนแล้วผ่านเมื่อ run ซ้ำ"),
  stopped: z.literal(true).optional().describe("ถูกสั่งหยุดก่อนจบ"),
  attempts: z
    .array(attemptReportSchema)
    .min(2)
    .optional()
    .describe("ผลของทุกรอบ มีเฉพาะ test ที่ถูก run ซ้ำ steps เป็นของรอบสุดท้าย"),
  errorAt: errorPositionSchema
    .optional()
    .describe("บรรทัดที่พังนอก step ใน test ที่เขียนเป็น TypeScript"),
  session: sessionReportSchema.optional(),
  pools: z
    .array(poolUseSchema)
    .min(1)
    .optional()
    .describe("แถวของข้อมูลใช้ครั้งเดียวที่ test นี้ใช้ไป รวมทุกรอบ"),
  video: videoReportSchema.optional(),
  videoError: z.string().optional().describe("เหตุผลที่บันทึกหรือแปลง video ไม่ได้"),
  network: networkReportSchema.optional(),
  networkError: z.string().optional(),
  mockvia: mockUseSchema
    .optional()
    .describe("มีเมื่อ test ใช้ Mockvia ไม่เก็บ header กับ body"),
  steps: z.array(stepReportSchema),
});

export const gitStateSchema = z.strictObject({
  commit: nonEmptyString,
  branch: nonEmptyString.optional().describe("ไม่มีเมื่อไม่ได้อยู่บน branch"),
});

export const runSourceSchema = z.enum(["app", "cli", "mcp"]);

export const resultsSchema = z.strictObject({
  version: z
    .union([z.literal(1), z.literal(2)])
    .describe("รุ่น 1 ใช้ชื่อโฟลเดอร์เป็น id และไม่มี source กับ git"),
  id: nonEmptyString.describe("UUID ของการ run"),
  folder: nonEmptyString
    .optional()
    .describe("ชื่อโฟลเดอร์ของการ run ใน resultsDir ไม่มีในรุ่น 1"),
  source: runSourceSchema.optional().describe("สั่ง run จากที่ไหน"),
  git: gitStateSchema.optional().describe("ไม่มีเมื่อ project ไม่อยู่ใน git"),
  project: z.string().optional(),
  environment: z.string().optional(),
  status: finalStatus,
  stopped: z
    .literal(true)
    .optional()
    .describe("ถูกสั่งหยุดก่อนจบ test ที่ยังไม่เริ่มไม่อยู่ใน tests"),
  startedAt: z.iso.datetime(),
  durationMs,
  capture: z.strictObject({
    screenshots: z.enum(["off", "every-step", "on-failure"]),
    video: captureModeSchema,
    network: z.boolean(),
    storage: z.boolean(),
  }),
  mockvia: mockviaReportSchema.optional().describe("มีเมื่อ run ใช้ Mockvia"),
  tests: z.array(testReportSchema),
});

export type ScreenshotReport = z.infer<typeof screenshotReportSchema>;
export type DownloadReport = z.infer<typeof downloadReportSchema>;
export type SavedValue = z.infer<typeof savedValueSchema>;
export type CommandOutput = z.infer<typeof commandOutputSchema>;
export type StepCall = z.infer<typeof stepCallSchema>;
export type StorageChange = z.infer<typeof storageChangeSchema>;
export type StepStorage = z.infer<typeof stepStorageSchema>;
export type VideoReport = z.infer<typeof videoReportSchema>;
export type NetworkReport = z.infer<typeof networkReportSchema>;
export type AttemptReport = z.infer<typeof attemptReportSchema>;
export type SessionReport = z.infer<typeof sessionReportSchema>;
export type StepProblem = z.infer<typeof stepProblemSchema>;
export type StepReport = z.infer<typeof stepReportSchema>;
export type PoolUse = z.infer<typeof poolUseSchema>;
export type DataRowReport = z.infer<typeof dataRowSchema>;
export type MockedRequest = z.infer<typeof mockedRequestSchema>;
export type AppliedMock = z.infer<typeof appliedMockSchema>;
export type MockUse = z.infer<typeof mockUseSchema>;
export type MockCoverage = z.infer<typeof mockCoverageSchema>;
export type MockviaReport = z.infer<typeof mockviaReportSchema>;
export type TestReport = z.infer<typeof testReportSchema>;
export type GitState = z.infer<typeof gitStateSchema>;
export type RunSource = z.infer<typeof runSourceSchema>;
export type Results = z.infer<typeof resultsSchema>;
