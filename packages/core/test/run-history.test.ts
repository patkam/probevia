import { spawn } from "node:child_process";
import { once } from "node:events";
import { readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Results, StepReport, TestReport } from "@probevia/schema";
import { expect, it } from "vitest";
import {
  lastResults,
  listRuns,
  openRun,
  readOverview,
  readProjectStats,
  rebuildHistory,
  recordRuns,
  testHistory,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const at = (day: number, hour = 7) =>
  new Date(2026, 11, day, hour, 10, 23).toISOString();
const folderOf = (number: number) =>
  `20261223-${String(number).padStart(6, "0")}-aaaaaa`;

function step(extra: Partial<StepReport> = {}): StepReport {
  return {
    description: "goto /",
    step: { goto: "/" },
    line: 1,
    column: 1,
    status: "passed",
    durationMs: 1,
    screenshots: [],
    ...extra,
  };
}

function report(
  id: string,
  tests: Partial<TestReport>[],
  extra: Partial<Results> = {},
): string {
  const startedAt = extra.startedAt ?? at(23);
  const results: Results = {
    version: 2,
    id,
    status: tests.some(({ status }) => status === "failed")
      ? "failed"
      : "passed",
    startedAt,
    durationMs: 1000,
    capture: {
      screenshots: "off",
      video: "off",
      network: false,
      storage: false,
    },
    tests: tests.map((test) => ({
      file: "a",
      name: "one",
      tags: [],
      browser: "chromium",
      status: "passed",
      startedAt,
      durationMs: 1,
      steps: [],
      ...test,
    })),
    ...extra,
  };
  return JSON.stringify(results);
}

const file = (number: number) => `${folderOf(number)}/results.json`;

it("lists the latest runs of one test in one browser", async () => {
  const dir = await project({
    [file(1)]: report("r1", [{}]),
    [file(2)]: report("r2", [
      { browser: "firefox" },
      { name: "two" },
      { file: "b" },
    ]),
    [file(3)]: report("r3", [{ status: "failed", stopped: true }]),
    [file(4)]: report("r4", [{ status: "failed" }]),
    [file(5)]: "{",
  });
  const test = { file: "a", name: "one", browser: "chromium" } as const;
  const run = { startedAt: at(23), stopped: false };
  expect(await testHistory(dir, test, 8)).toEqual([
    { ...run, runId: "r4", status: "failed" },
    { ...run, runId: "r3", status: "failed", stopped: true },
    { ...run, runId: "r1", status: "passed" },
  ]);
  expect(await testHistory(dir, test, 1)).toHaveLength(1);
});

it("keeps the results of a YAML test that got a new name", async () => {
  const yaml = "tests/a.probe.yaml";
  const old = { file: yaml, name: "old" };
  const dir = await project({
    [yaml]: "name: newest\nsteps:\n  - goto: /\n",
    [`results/${file(1)}`]: report("r1", [{ ...old, status: "failed" }], {
      startedAt: at(1),
    }),
    [`results/${file(2)}`]: report("r2", [{ ...old, name: "new" }], {
      startedAt: at(2),
    }),
  });
  const resultsDir = join(dir, "results");
  const test = { file: yaml, name: "newest" };
  const runs = await testHistory(
    resultsDir,
    { ...test, browser: "chromium" },
    8,
  );
  expect(runs.map(({ runId }) => runId)).toEqual(["r2", "r1"]);
  const last = await lastResults(resultsDir);
  expect(last(yaml, "newest")).toMatchObject({ runId: "r2" });
  const from = new Date(at(1));
  expect((await readProjectStats(resultsDir, from)).tests).toMatchObject([
    { name: "new", runs: 2 },
  ]);
  const overview = await readOverview(dir, resultsDir, from);
  expect(overview).toMatchObject({
    neverRun: [],
    tests: [{ ...test, runs: 2, failures: 1, failing: false }],
  });
});

it("keeps the rows of a table apart", async () => {
  const row = (number: number) => ({
    row: { number, label: "", file: "data/a.csv", line: number + 1 },
  });
  const dir = await project({
    [file(1)]: report("r1", [row(1), { ...row(2), status: "failed" }]),
  });
  const test = { file: "a", name: "one", browser: "chromium" } as const;
  expect(await testHistory(dir, test, 8)).toEqual([]);
  expect(await testHistory(dir, { ...test, row: 2 }, 8)).toMatchObject([
    { runId: "r1", status: "failed" },
  ]);
});

it("keeps what the results say about each test and step", async () => {
  const dir = await project({
    [file(1)]: report(
      "r1",
      [
        {
          status: "failed",
          error: "ไม่พบปุ่ม",
          video: { path: "assets/a/video.mp4" },
          attempts: [1, 2].map(() => ({
            status: "failed",
            startedAt: at(23),
            durationMs: 1,
          })),
          steps: [
            step(),
            step({
              step: { click: { text: "x" } },
              status: "failed",
              error: "ไม่พบปุ่ม",
              screenshots: [
                { name: "a", path: "assets/a/1.png", automatic: true },
              ],
            }),
          ],
        },
      ],
      { source: "cli", git: { commit: "abc", branch: "main" } },
    ),
  });
  await recordRuns(dir);
  const database = new DatabaseSync(join(dir, "history.db"));
  expect(database.prepare("SELECT * FROM runs").get()).toMatchObject({
    folder: folderOf(1),
    source: "cli",
    git_branch: "main",
    git_commit: "abc",
    finished_at: new Date(Date.parse(at(23)) + 1000).toISOString(),
  });
  expect(database.prepare("SELECT * FROM test_results").get()).toMatchObject({
    retries: 1,
    video: "assets/a/video.mp4",
    har: null,
  });
  expect(database.prepare("SELECT * FROM step_results").all()).toMatchObject([
    { position: 1, kind: "goto", screenshot: null },
    { kind: "click", error: "ไม่พบปุ่ม", screenshot: "assets/a/1.png" },
  ]);
  database.close();
});

it("pages and filters runs, newest first", async () => {
  const environments = ["dev", "staging"];
  const runs = [1, 2, 3, 4, 5].map((day) => [
    file(day),
    report(`r${day}`, [{ status: day === 3 ? "failed" : "passed" }], {
      startedAt: at(day),
      ...(day === 5 ? { stopped: true, status: "failed" } : {}),
      environment: environments[day % 2] as string,
    }),
  ]);
  const dir = await project(Object.fromEntries(runs));
  const ids = async (...args: [object, { limit: number; offset?: number }]) => {
    const page = await listRuns(dir, ...args);
    return [page.total, ...page.runs.map(({ id }) => id)];
  };
  expect(await ids({}, { limit: 2 })).toEqual([5, "r5", "r4"]);
  expect(await ids({}, { limit: 2, offset: 4 })).toEqual([5, "r1"]);
  expect(await ids({ status: "failed" }, { limit: 9 })).toEqual([1, "r3"]);
  expect(await ids({ status: "stopped" }, { limit: 9 })).toEqual([1, "r5"]);
  expect(await ids({ environment: "dev" }, { limit: 9 })).toEqual([
    2,
    "r4",
    "r2",
  ]);
  expect(await ids({ from: at(2), to: at(4) }, { limit: 9 })).toEqual([
    2,
    "r3",
    "r2",
  ]);
  const { environments: known } = await listRuns(dir, {}, { limit: 1 });
  expect(known).toEqual(environments);
  expect(await listRuns(join(dir, "none"), {}, { limit: 1 })).toEqual({
    runs: [],
    total: 0,
    environments: [],
  });
  expect(await readdir(dir)).not.toContain("none");
});

it("forgets a run when its folder is gone", async () => {
  const dir = await project({
    [file(1)]: report("r1", [{}]),
    [file(2)]: report("r2", [{}]),
  });
  await recordRuns(dir);
  await rm(join(dir, folderOf(1)), { recursive: true });
  const { runs } = await listRuns(dir, {}, { limit: 9 });
  expect(runs.map(({ id }) => id)).toEqual(["r2"]);
});

it("opens a run by its id or by the name of its folder", async () => {
  const dir = await project({
    [file(1)]: report("4b9f1c", [{}]),
    [file(2)]: "{}",
  });
  expect((await openRun(dir, "4b9f1c")).dir).toBe(join(dir, folderOf(1)));
  expect((await openRun(dir, folderOf(1))).results.id).toBe("4b9f1c");
  const messageOf = async (id: string) =>
    (await failure(() => openRun(dir, id)))[0]?.message;
  expect(await messageOf("../secrets")).toContain("ไม่พบผล");
  expect(await messageOf(folderOf(9))).toContain("ไม่พบผล");
  expect(await messageOf(folderOf(2))).toContain("อ่านผล");
});

it("reads results that an older Probevia wrote", async () => {
  const dir = await project({
    [file(1)]: report(folderOf(1), [{}], { version: 1 }),
  });
  const { runs } = await listRuns(dir, {}, { limit: 9 });
  expect(runs).toMatchObject([{ id: folderOf(1), browsers: ["chromium"] }]);
});

const allRows = (dir: string) => {
  const database = new DatabaseSync(join(dir, "history.db"));
  try {
    return ["runs", "test_results", "step_results"].map((table) =>
      database.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all(),
    );
  } finally {
    database.close();
  }
};

it("gives the same history after a rebuild, even from a broken file", async () => {
  const dir = await project({
    [file(1)]: report("r1", [{ steps: [step()] }, { name: "two" }]),
    [file(2)]: report("r2", [{ steps: [step(), step()] }]),
  });
  await recordRuns(dir);
  const before = allRows(dir);
  expect(before[2]).toHaveLength(3);
  await rm(join(dir, "history.db"));
  expect(await rebuildHistory(dir)).toBe(2);
  expect(allRows(dir)).toEqual(before);
  expect(await rebuildHistory(dir)).toBe(2);
  expect(allRows(dir)).toEqual(before);

  await writeFile(join(dir, "history.db"), "not a database".repeat(100));
  await recordRuns(dir);
  expect(allRows(dir)).toEqual(before);
  expect(await readdir(dir)).toContain("history.db.broken");

  const bytes = await readFile(join(dir, "history.db"));
  bytes.fill(7, 4096, 4096 * 6);
  await writeFile(join(dir, "history.db"), bytes);
  expect(await rebuildHistory(dir)).toBe(2);
  expect(allRows(dir)).toEqual(before);
});

it("brings an older database up to date, and refuses a newer one", async () => {
  const dir = await project({ [file(1)]: report("r1", [{}]) });
  const path = join(dir, "history.db");
  new DatabaseSync(path).close();
  await recordRuns(dir);
  expect(allRows(dir)[0]).toHaveLength(1);
  const database = new DatabaseSync(path);
  database.exec("PRAGMA user_version = 99");
  database.close();
  expect((await failure(() => recordRuns(dir)))[0]?.message).toContain(
    "รุ่นใหม่กว่า",
  );
});

it("still works after the project has moved", async () => {
  const dir = await project({ [`old/${file(1)}`]: report("r1", [{}]) });
  await recordRuns(join(dir, "old"));
  await rename(join(dir, "old"), join(dir, "new"));
  const opened = await openRun(join(dir, "new"), "r1");
  expect(opened.dir).toBe(join(dir, "new", folderOf(1)));
});

it("takes runs from several programs at the same time", async () => {
  const dir = await project();
  const programs = 6;
  const each = 5;
  const code = `
    import { mkdirSync, writeFileSync } from "node:fs";
    const { recordRuns } = await import(${JSON.stringify(
      new URL("../dist/index.js", import.meta.url).href,
    )});
    const [dir, program, text] = process.argv.slice(1);
    for (let index = 1; index <= ${each}; index += 1) {
      const number = String(program * 10 + index).padStart(6, "0");
      const folder = dir + "/20261223-" + number + "-aaaaaa";
      mkdirSync(folder);
      writeFileSync(folder + "/results.json", text.replace("RUN", number));
      await recordRuns(dir);
    }`;
  const codes = await Promise.all(
    Array.from({ length: programs }, async (_, program) => {
      const text = report("RUN", [{ steps: [step()] }]);
      const child = spawn(
        process.execPath,
        ["--input-type=module", "-e", code, dir, String(program), text],
        { stdio: "inherit" },
      );
      return (await once(child, "exit"))[0];
    }),
  );
  expect(codes).toEqual(codes.map(() => 0));
  const [runs, tests, steps] = allRows(dir);
  expect([runs?.length, tests?.length, steps?.length]).toEqual([30, 30, 30]);
}, 60_000);

it("counts results, days and tests that need a look", async () => {
  const failed = { status: "failed", error: "พัง" } as const;
  const other = { name: "two", file: "b" };
  const broken = {
    ...other,
    ...failed,
    steps: [step(), step({ status: "failed" }), step({ status: "skipped" })],
  };
  const dir = await project({
    [file(1)]: report("r1", [{ ...failed }], { startedAt: at(1) }),
    [file(2)]: report("r2", [{}, { ...other }], { startedAt: at(20) }),
    [file(3)]: report("r3", [{ ...failed }, { ...other, ...failed }], {
      startedAt: at(21),
    }),
    [file(4)]: report("r4", [{}, broken], {
      startedAt: at(22),
      durationMs: 3000,
    }),
    [file(5)]: report(
      "r5",
      [
        { name: "three", flaky: true },
        { ...other, stopped: true },
      ],
      { startedAt: at(22, 9), durationMs: 90_000, stopped: true },
    ),
  });
  const stats = await readProjectStats(dir, new Date(at(15)));
  expect(stats).toMatchObject({
    runs: 4,
    passed: 4,
    failed: 3,
    averageMs: 1667,
    averageTestMs: 1,
    days: [
      { day: "2026-12-20", passed: 2, failed: 0 },
      { day: "2026-12-21", passed: 0, failed: 2 },
      { day: "2026-12-22", passed: 2, failed: 1 },
    ],
  });
  expect(stats.tests).toEqual([
    {
      file: "a",
      name: "one",
      runs: 3,
      failures: 1,
      failing: false,
      flaky: true,
    },
    {
      file: "a",
      name: "three",
      runs: 1,
      failures: 0,
      failing: false,
      flaky: true,
    },
    {
      file: "b",
      name: "two",
      runs: 3,
      failures: 2,
      failing: true,
      flaky: false,
      lastFailure: { runId: "r4", browser: "chromium", error: "พัง", step: 2 },
    },
  ]);
  const later = await readProjectStats(dir, new Date(at(30)));
  expect(later).toEqual({ runs: 0, passed: 0, failed: 0, days: [], tests: [] });
});

it("looks only at tests that are still written, and finds those never run", async () => {
  const yaml = (name: string) => `name: ${name}\nsteps:\n  - goto: /\n`;
  const rows = [1, 2].map((number) => ({
    file: "tests/a.probe.yaml",
    name: "a",
    status: "failed" as const,
    row: { number, label: "", file: "data/a.csv", line: number + 1 },
  }));
  const root = await project({
    "tests/a.probe.yaml": yaml("a"),
    "tests/b.probe.yaml": yaml("b"),
    "tests/unreadable.probe.yaml": "nam: x\n",
    [`results/${file(1)}`]: report("r1", [
      ...rows,
      { file: "tests/old.probe.yaml", name: "old", status: "failed" },
    ]),
  });
  const from = new Date(at(20));
  const overview = await readOverview(root, join(root, "results"), from);
  expect(overview).toMatchObject({
    runs: 1,
    failed: 3,
    written: 3,
    neverRun: [{ file: "tests/b.probe.yaml", name: "b" }],
    tests: [{ name: "a", failing: true, lastFailure: { runId: "r1", row: 2 } }],
  });
  expect(overview.tests).toHaveLength(1);
});

it("knows a test that ran before the chosen days, but not one only stopped", async () => {
  const yaml = (name: string) => `name: ${name}\nsteps:\n  - goto: /\n`;
  const ran = { file: "tests/early.probe.yaml", name: "early" };
  const cut = { file: "tests/cut.probe.yaml", name: "cut" };
  const root = await project({
    [ran.file]: yaml(ran.name),
    [cut.file]: yaml(cut.name),
    [`results/${file(1)}`]: report("r1", [ran, { ...cut, stopped: true }], {
      startedAt: at(10),
    }),
  });
  const from = new Date(at(20));
  const overview = await readOverview(root, join(root, "results"), from);
  expect(overview).toMatchObject({ runs: 0, tests: [], neverRun: [cut] });
});
