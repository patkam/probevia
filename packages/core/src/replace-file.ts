import { randomBytes } from "node:crypto";
import {
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const mostTries = 15;
const retryAfterMs = 20;
const heldByAnother = new Set(["EPERM", "EACCES", "EBUSY"]);

async function whenFree<Result>(
  action: () => Promise<Result>,
): Promise<Result> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await action();
    } catch (error) {
      const { code = "" } = error as NodeJS.ErrnoException;
      if (tries === mostTries || !heldByAnother.has(code)) throw error;
      await sleep(retryAfterMs * tries);
    }
  }
}

export function readText(file: string): Promise<string> {
  return whenFree(() => readFile(file, "utf8"));
}

export function readBytes(file: string): Promise<Buffer> {
  return whenFree(() => readFile(file));
}

export async function replaceFile(
  file: string,
  content: string | Uint8Array,
): Promise<void> {
  const target = await realpath(file);
  const { mode } = await stat(target);
  const written = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(written, content, { flag: "wx", mode });
    await whenFree(() => rename(written, target));
  } catch (error) {
    await rm(written, { force: true });
    throw error;
  }
}
