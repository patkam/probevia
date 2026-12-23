import { z } from "zod";

export const durationSchema = z
  .string({
    error: ({ input }) =>
      typeof input === "number"
        ? `ต้องมีหน่วย เช่น ${input}s หรือ ${input}ms`
        : "ต้องเป็นแบบ 500ms, 5s หรือ 1m",
  })
  .regex(/^\d+(\.\d+)?(ms|s|m)$/, "ต้องเป็นแบบ 500ms, 5s หรือ 1m")
  .describe("ระยะเวลา เช่น 500ms, 5s หรือ 1m");

export const nonEmptyString = z.string().min(1);

export const variableNamePattern = /^[\p{L}_][\p{L}\p{M}\p{N}_]*$/u;

export const variableNameRule =
  "ใช้ได้เฉพาะตัวอักษรไทยหรืออังกฤษ ตัวเลข และ _ และห้ามขึ้นต้นด้วยตัวเลข";

export const variableNameSchema = z
  .string()
  .regex(variableNamePattern, variableNameRule);

export const scalarSchema = z.union([z.string(), z.number(), z.boolean()]);

export type Scalar = z.infer<typeof scalarSchema>;

export const downloadableBrowserSchema = z.enum([
  "chromium",
  "firefox",
  "webkit",
]);

export type DownloadableBrowser = z.infer<typeof downloadableBrowserSchema>;

export const browserSchema = z.enum([
  "chrome",
  "msedge",
  ...downloadableBrowserSchema.options,
]);

export type Browser = z.infer<typeof browserSchema>;
