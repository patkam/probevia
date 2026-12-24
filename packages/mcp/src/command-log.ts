import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { SecretRegistry } from "@probevia/core";

import { logFolder } from "./log-files.js";

const longestResult = 500;

export interface CommandRecord {
  startedAt: Date;
  tool: string;
  arguments: unknown;
  ok: boolean;
  result: string;
  durationMs: number;
}

function maskAll(value: unknown, secrets: SecretRegistry): unknown {
  if (typeof value === "string") return secrets.mask(value);
  if (Array.isArray(value)) return value.map((item) => maskAll(item, secrets));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      secrets.mask(key),
      maskAll(item, secrets),
    ]),
  );
}

function dayOf(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export async function writeCommand(
  resultsDir: string,
  { startedAt, tool, ok, result, durationMs, ...rest }: CommandRecord,
  secrets: SecretRegistry,
): Promise<void> {
  const masked = [...secrets.mask(result)];
  const line = {
    time: startedAt.toISOString(),
    tool: secrets.mask(tool),
    arguments: maskAll(rest.arguments, secrets),
    ok,
    result:
      masked.length > longestResult
        ? `${masked.slice(0, longestResult).join("")}…`
        : masked.join(""),
    durationMs: Math.round(durationMs),
  };
  const folder = join(resultsDir, logFolder);
  await mkdir(folder, { recursive: true });
  await appendFile(
    join(folder, `${dayOf(startedAt)}.jsonl`),
    `${JSON.stringify(line)}\n`,
  );
}
