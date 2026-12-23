import { createHash } from "node:crypto";
import { createReadStream, type Stats } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import type { StepActions } from "@probevia/schema";
import { displayPath } from "./diagnostics.js";

type FileAction = StepActions["file"];
type FileChecks = FileAction["expect"];

export interface FileStepContext {
  root: string;
  signal: AbortSignal;
  timeoutMs: number;
}

const intervalMs = 100;
const excerptBytes = 600;
const excerptLength = 200;
const listedFiles = 5;
const utf16Mark = Buffer.from([0xff, 0xfe]);

const isMissing = (error: unknown) =>
  ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");

async function statOf(file: string): Promise<Stats | undefined> {
  try {
    return await stat(file);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

async function describeFolder(folder: string, shown: string): Promise<string> {
  const names = await readdir(folder).catch(() => undefined);
  if (names === undefined) return `ไม่มีโฟลเดอร์ ${shown}`;
  if (names.length === 0) return "โฟลเดอร์นี้ว่าง";
  const more =
    names.length > listedFiles ? ` และอีก ${names.length - listedFiles}` : "";
  return `ในโฟลเดอร์นี้มี ${names.sort().slice(0, listedFiles).join(", ")}${more}`;
}

async function sha256Of(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

async function problemWithText(
  file: string,
  shown: string,
  text: string,
): Promise<string | undefined> {
  const content = await readFile(file);
  const encoding = content.subarray(0, 2).equals(utf16Mark)
    ? "utf16le"
    : "utf8";
  if (content.includes(Buffer.from(text, encoding))) return undefined;
  const missing = `ไม่พบ "${text}" ใน ${shown}`;
  if (encoding === "utf8" && content.includes(0)) {
    return `${missing} ซึ่งไม่ใช่ไฟล์ข้อความ`;
  }
  if (content.length === 0) return `${missing} ซึ่งเป็นไฟล์ว่าง`;
  const start = content.subarray(0, excerptBytes).toString(encoding);
  const excerpt = [...start.replace(/^\uFEFF/, "")].slice(0, excerptLength);
  return `${missing} เนื้อหาเริ่มด้วย "${excerpt.join("").trimEnd()}"`;
}

function problemWithSize(
  size: number,
  shown: string,
  { sizeMin, sizeMax }: FileChecks,
): string | undefined {
  const actual = `${shown} มีขนาด ${size} byte`;
  if (sizeMin !== undefined && size < sizeMin) {
    return `${actual} แต่คาดว่าไม่น้อยกว่า ${sizeMin} byte`;
  }
  if (sizeMax !== undefined && size > sizeMax) {
    return `${actual} แต่คาดว่าไม่เกิน ${sizeMax} byte`;
  }
  return undefined;
}

async function problemWithContent(
  file: string,
  shown: string,
  { contains, sha256 }: FileChecks,
): Promise<string | undefined> {
  if (contains !== undefined) {
    const problem = await problemWithText(file, shown, contains);
    if (problem !== undefined) return problem;
  }
  if (sha256 === undefined) return undefined;
  const actual = await sha256Of(file);
  return actual === sha256.toLowerCase()
    ? undefined
    : `sha256 ของ ${shown} คือ ${actual} แต่คาดว่า ${sha256}`;
}

function fileChecker({ path, expect }: FileAction, root: string) {
  const file = resolve(root, path);
  const shown = displayPath(file, root);
  let checked: { version: string; problem: string | undefined } | undefined;
  return async (): Promise<string | undefined> => {
    const stats = await statOf(file);
    if (!stats) {
      if (expect.exists === false) return undefined;
      const folder = dirname(file);
      const listed = await describeFolder(folder, displayPath(folder, root));
      return `ไม่พบไฟล์ ${file} ${listed}`;
    }
    if (expect.exists === false) return `คาดว่าไม่มี ${shown} แต่มีอยู่`;
    if (!stats.isFile()) return `${shown} เป็นโฟลเดอร์ ไม่ใช่ไฟล์`;
    const version = `${stats.size} ${stats.mtimeMs}`;
    if (checked?.version !== version) {
      const problem =
        problemWithSize(stats.size, shown, expect) ??
        (await problemWithContent(file, shown, expect));
      checked = { version, problem };
    }
    return checked.problem;
  };
}

export async function runFileStep(
  action: FileAction,
  { root, signal, timeoutMs }: FileStepContext,
): Promise<void> {
  const check = fileChecker(action, root);
  for (;;) {
    const problem = await check();
    if (problem === undefined) return;
    if (signal.aborted) throw new Error(`${problem} (รอ ${timeoutMs} ms)`);
    await sleep(intervalMs, undefined, { signal }).catch(() => {});
  }
}
