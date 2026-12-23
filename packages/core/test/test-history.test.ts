import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Results, TestReport } from "@probevia/schema";
import { afterEach, beforeEach, expect, it } from "vitest";
import { testHistory } from "../src/index.js";

const startedAt = "2026-12-23T07:10:23.000Z";
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "probevia-history-"));
});

afterEach(() => rm(dir, { recursive: true, force: true }));

async function save(id: string, tests: Partial<TestReport>[]) {
  const results: Results = {
    version: 1,
    id,
    status: "failed",
    startedAt,
    durationMs: 1,
    capture: {
      screenshots: "off",
      video: "off",
      network: false,
      storage: false,
    },
    tests: tests.map((extra) => ({
      file: "a",
      name: "one",
      tags: [],
      browser: "chromium",
      status: "passed",
      startedAt,
      durationMs: 1,
      steps: [],
      ...extra,
    })),
  };
  await mkdir(join(dir, id));
  await writeFile(join(dir, id, "results.json"), JSON.stringify(results));
}

it("lists the latest runs of one test in one browser", async () => {
  const id = (number: number) => `20261223-00000${number}-aaaaaa`;
  await save(id(1), [{}]);
  await save(id(2), [{ browser: "firefox" }, { name: "two" }, { file: "b" }]);
  await save(id(3), [{ status: "failed", stopped: true }]);
  await save(id(4), [{ status: "failed" }]);
  await save(id(5), []);
  await writeFile(join(dir, id(5), "results.json"), "{");
  const test = { file: "a", name: "one", browser: "chromium" } as const;
  const run = { startedAt, stopped: false };
  expect(await testHistory(dir, test, 8)).toEqual([
    { ...run, runId: id(4), status: "failed" },
    { ...run, runId: id(3), status: "failed", stopped: true },
    { ...run, runId: id(1), status: "passed" },
  ]);
  expect(await testHistory(dir, test, 1)).toHaveLength(1);
});
