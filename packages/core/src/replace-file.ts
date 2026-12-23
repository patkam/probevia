import { randomBytes } from "node:crypto";
import { realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const renameTries = 10;
const retryAfterMs = 20;
const heldByAnother = new Set(["EPERM", "EACCES", "EBUSY"]);

async function renameWhenFree(from: string, to: string): Promise<void> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await rename(from, to);
    } catch (error) {
      const { code = "" } = error as NodeJS.ErrnoException;
      if (tries === renameTries || !heldByAnother.has(code)) throw error;
      await sleep(retryAfterMs * tries);
    }
  }
}

export async function replaceFile(file: string, text: string): Promise<void> {
  const target = await realpath(file);
  const { mode } = await stat(target);
  const written = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(written, text, { flag: "wx", mode });
    await renameWhenFree(written, target);
  } catch (error) {
    await rm(written, { force: true });
    throw error;
  }
}
