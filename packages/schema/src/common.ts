import { z } from "zod";

export const durationSchema = z
  .string()
  .regex(/^\d+(\.\d+)?(ms|s|m)$/, "ต้องเป็นแบบ 500ms, 5s หรือ 1m")
  .describe("ระยะเวลา เช่น 500ms, 5s หรือ 1m");

export const nonEmptyString = z.string().min(1);

export const browserSchema = z.enum(["chromium", "firefox", "webkit"]);

export type Browser = z.infer<typeof browserSchema>;
