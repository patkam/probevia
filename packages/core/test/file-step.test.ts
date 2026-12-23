import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { StepActions } from "@probevia/schema";
import { expect, it } from "vitest";
import { runFileStep } from "../src/file-step.js";
import { project } from "./helpers.js";

type Checks = StepActions["file"]["expect"];

const csv = "order_id,total\n1,ลำโพง\n";

function check(root: string, path: string, checks: Checks, timeoutMs = 150) {
  return runFileStep(
    { path, expect: checks },
    { root, timeoutMs, signal: AbortSignal.timeout(timeoutMs) },
  );
}

async function problem(...given: Parameters<typeof check>): Promise<string> {
  try {
    await check(...given);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the step to fail");
}

it("passes when every check holds, from the project folder or anywhere", async () => {
  const root = await project({ "out/a.csv": csv });
  const sha256 = createHash("sha256").update(csv).digest("hex").toUpperCase();
  const size = Buffer.byteLength(csv);
  const all = { exists: true, sizeMin: size, sizeMax: size, contains: "ลำโพง" };
  await check(root, "out/a.csv", { ...all, sha256 });
  await check("/", join(root, "out/a.csv"), { sha256 });
  await check(root, "out/b.csv", { exists: false });
  await check(root, "nowhere/b.csv", { exists: false });
});

it("reads a UTF-16 file as Excel saves it", async () => {
  const root = await project();
  const text = Buffer.from("\uFEFFราคา\t890", "utf16le");
  await writeFile(join(root, "a.txt"), text);
  await check(root, "a.txt", { contains: "ราคา\t890" });
  expect(await problem(root, "a.txt", { contains: "x" })).toContain(
    'เนื้อหาเริ่มด้วย "ราคา\t890"',
  );
});

it.each<[string, Checks, string]>([
  ["a small file", { sizeMin: 100 }, "มีขนาด 33 byte แต่คาดว่าไม่น้อยกว่า 100 byte"],
  ["a large file", { sizeMax: 1 }, "มีขนาด 33 byte แต่คาดว่าไม่เกิน 1 byte"],
  [
    "missing text",
    { contains: "refund" },
    'ไม่พบ "refund" ใน a.csv เนื้อหาเริ่มด้วย "order_id,total\n1,ลำโพง" (รอ 150 ms)',
  ],
  [
    "another hash",
    { sha256: "abc" },
    `sha256 ของ a.csv คือ ${createHash("sha256").update(csv).digest("hex")} แต่คาดว่า abc`,
  ],
  ["an unwanted file", { exists: false }, "คาดว่าไม่มี a.csv แต่มีอยู่"],
])("tells what it found in %s", async (_name, checks, message) => {
  const root = await project({ "a.csv": csv });
  expect(await problem(root, "a.csv", checks)).toContain(message);
});

it("tells what is there instead of a missing file", async () => {
  const names = ["1", "2", "3", "4", "5", "6"].map((name) => [name, ""]);
  const root = await project({
    "out/b.csv": "",
    ...Object.fromEntries(names.map(([name]) => [`many/${name}`, ""])),
  });
  await mkdir(join(root, "none"));
  const missing = (path: string) => problem(root, path, { exists: true });
  expect(await missing("out/a.csv")).toBe(
    `ไม่พบไฟล์ ${join(root, "out/a.csv")} ในโฟลเดอร์นี้มี b.csv (รอ 150 ms)`,
  );
  expect(await missing("many/a.csv")).toContain("1, 2, 3, 4, 5 และอีก 1");
  expect(await missing("none/a.csv")).toContain("โฟลเดอร์นี้ว่าง");
  expect(await missing("nowhere/a.csv")).toContain("ไม่มีโฟลเดอร์ nowhere");
  expect(await missing("out")).toContain("out เป็นโฟลเดอร์ ไม่ใช่ไฟล์");
});

it("says when a file has no text", async () => {
  const root = await project({ "empty.txt": "", "a.bin": "a\0b" });
  expect(await problem(root, "empty.txt", { contains: "x" })).toContain(
    "ซึ่งเป็นไฟล์ว่าง",
  );
  expect(await problem(root, "a.bin", { contains: "x" })).toContain(
    "ซึ่งไม่ใช่ไฟล์ข้อความ",
  );
});

it("waits for a file that is still being written, or removed", async () => {
  const root = await project({ "old.csv": csv });
  setTimeout(() => writeFile(join(root, "a.csv"), "order"), 50);
  setTimeout(() => writeFile(join(root, "a.csv"), csv), 250);
  setTimeout(() => rm(join(root, "old.csv")), 150);
  await Promise.all([
    check(root, "a.csv", { contains: "ลำโพง" }, 5000),
    check(root, "old.csv", { exists: false }, 5000),
  ]);
});
