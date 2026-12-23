import { z } from "zod";
import { browserSchema, nonEmptyString } from "./common.js";

const durationMs = z.number().min(0);
const finalStatus = z.enum(["passed", "failed"]);

export const screenshotReportSchema = z.strictObject({
  name: z.string(),
  path: nonEmptyString.describe("path จากโฟลเดอร์ของการ run"),
  automatic: z.boolean().describe("false เมื่อมาจาก step screenshot"),
});

export const stepReportSchema = z.strictObject({
  description: z.string(),
  line: z.int().min(1),
  column: z.int().min(1),
  status: z.enum(["passed", "failed", "skipped"]),
  durationMs,
  error: z.string().optional(),
  usedFallback: z.string().optional(),
  screenshots: z.array(screenshotReportSchema),
  screenshotError: z.string().optional(),
});

export const testReportSchema = z.strictObject({
  file: nonEmptyString.describe("path จากราก project"),
  name: z.string(),
  tags: z.array(z.string()),
  browser: browserSchema,
  status: finalStatus,
  startedAt: z.iso.datetime(),
  durationMs,
  error: z.string().optional(),
  steps: z.array(stepReportSchema),
});

export const resultsSchema = z.strictObject({
  version: z.literal(1),
  id: nonEmptyString,
  project: z.string().optional(),
  environment: z.string().optional(),
  status: finalStatus,
  startedAt: z.iso.datetime(),
  durationMs,
  capture: z.strictObject({
    screenshots: z.enum(["off", "every-step", "on-failure"]),
  }),
  tests: z.array(testReportSchema),
});

export type ScreenshotReport = z.infer<typeof screenshotReportSchema>;
export type StepReport = z.infer<typeof stepReportSchema>;
export type TestReport = z.infer<typeof testReportSchema>;
export type Results = z.infer<typeof resultsSchema>;
