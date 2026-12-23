import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Driver } from "@probevia/core";
import { resultsSchema } from "@probevia/schema";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import {
  type Connection,
  connect,
  removeFolder,
  type Shop,
  shopProject,
  startShop,
} from "./helpers.js";

let shop: Shop;
let dir: string;
const opened: Connection[] = [];

beforeAll(async () => {
  shop = await startShop();
});

afterAll(() => shop?.close());

beforeEach(async () => {
  dir = await shopProject(shop.url);
  await mkdir(join(dir, "tests"));
});

afterEach(async () => {
  await Promise.all(opened.splice(0).map((connection) => connection.close()));
  await removeFolder(dir);
}, 30_000);

async function open(options: { driver?: Driver; waitMs?: number } = {}) {
  const connection = await connect({ project: dir, ...options });
  opened.push(connection);
  return connection;
}

const addTest = (name: string, body: string) =>
  writeFile(join(dir, `tests/${name}.probe.yaml`), `name: ${name}\n${body}`);

function slowDriver() {
  const gate = Promise.withResolvers<void>();
  const driver: Driver = {
    open: async () => ({
      execute: () => gate.promise,
      screenshot: async () => new Uint8Array(),
      close: async () => {},
    }),
  };
  return { driver, release: gate.resolve };
}

async function finished(call: Connection["call"], text: string) {
  let summary = JSON.parse(text);
  while (summary.status === "running") {
    const { runId } = summary;
    summary = JSON.parse((await call("get_results", { runId })).text);
  }
  return summary;
}

it("tells which test failed and why, as in results.json", async () => {
  await addTest("home", "tags: [smoke]\nsteps:\n  - goto: /\n");
  const { call } = await open();
  const ran = await call("run_tests", { paths: ["tests", "failing"] });
  expect(ran.ok, ran.text).toBe(true);
  const summary = await finished(call, ran.text);
  const file = join(dir, "probevia-results", summary.runId, "results.json");
  const results = resultsSchema.parse(JSON.parse(await readFile(file, "utf8")));
  expect(summary).toMatchObject({
    status: "failed",
    passed: results.tests.filter(({ status }) => status === "passed").length,
    failed: results.tests.filter(({ status }) => status === "failed").length,
  });
  expect(summary.tests.map((test: { name: string }) => test.name)).toEqual(
    results.tests.map(({ name }) => name),
  );
  for (const [index, test] of results.tests.entries()) {
    const step = test.steps.find(({ status }) => status === "failed");
    if (!step) continue;
    expect(summary.tests[index].failedStep).toMatchObject({
      step: step.description,
      at: `${step.file ?? test.file}:${step.line}`,
      error: step.error,
    });
    expect(summary.tests[index].screenshots[0].bytes).toBeGreaterThan(1000);
  }
  const again = await call("get_results", { runId: summary.runId });
  expect(JSON.parse(again.text)).toEqual(summary);
  const listed = JSON.parse(
    (await call("list_tests", { filter: "SMOKE" })).text,
  );
  expect(listed.tests).toEqual([
    {
      name: "home",
      file: "tests/home.probe.yaml",
      tags: ["smoke"],
      lastResult: expect.objectContaining({
        status: "passed",
        runId: summary.runId,
      }),
    },
  ]);
}, 110_000);

it("answers before a long run ends and reports progress", async () => {
  await addTest("slow", "steps:\n  - goto: /\n");
  const { driver, release } = slowDriver();
  const { call, client } = await open({ driver, waitMs: 600 });
  const messages: (string | undefined)[] = [];
  const first = await client.callTool(
    { name: "run_tests", arguments: { paths: ["tests"] } },
    undefined,
    { onprogress: ({ message }) => messages.push(message) },
  );
  const [content] = first.content as { text: string }[];
  const running = JSON.parse(content?.text ?? "");
  expect(running).toMatchObject({ status: "running" });
  expect(running.next).toContain(running.runId);
  expect(messages.at(-1)).toContain("test 1 จาก 1: slow");
  const second = await call("run_tests");
  expect(second.ok).toBe(false);
  expect(second.text).toContain(`มีการ run อยู่แล้ว (${running.runId})`);
  release();
  const { text } = await call("get_results", { runId: running.runId });
  expect(JSON.parse(text)).toMatchObject({ status: "passed", passed: 1 });
});

it("answers a waiting call when the server closes", async () => {
  await addTest("slow", "steps:\n  - goto: /\n");
  const { driver, release } = slowDriver();
  const { call, close } = await open({ driver });
  const pending = call("run_tests", { paths: ["tests"] });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const closing = close();
  expect(JSON.parse((await pending).text)).toMatchObject({ status: "running" });
  await closing;
  release();
});

it("refuses shell steps and sites outside the allowlist", async () => {
  await addTest("command", "steps:\n  - shell: { run: echo hi }\n");
  await addTest("elsewhere", "steps:\n  - goto: https://example.com/\n");
  const { call } = await open();
  const { text } = await call("run_tests", { paths: ["tests"] });
  const { tests } = await finished(call, text);
  expect(tests.map((test: { status: string }) => test.status)).toEqual([
    "failed",
    "failed",
  ]);
  expect(JSON.stringify(tests[0])).toContain("shell ไม่ได้");
  expect(JSON.stringify(tests[1])).toContain("ไม่อนุญาตให้เปิด example.com");
}, 60_000);

it("explains runs that cannot start", async () => {
  await addTest("broken", "steps:\n  - goto: /\n  - fly: away\n");
  await addTest("home", "steps:\n  - goto: /\n");
  const { call } = await open();
  const messageFor = async (name: string, input: object) => {
    const { ok, text } = await call(name, input);
    expect(ok).toBe(false);
    return text;
  };
  expect(await messageFor("run_tests", { paths: ["../.."] })).toContain(
    "อยู่นอก project",
  );
  expect(await messageFor("run_tests", { env: "production" })).toContain(
    "production",
  );
  expect(await messageFor("run_tests", { paths: ["tests"] })).toContain(
    "tests/broken.probe.yaml:4",
  );
  expect(
    await messageFor("run_tests", { paths: ["failing"], tags: ["none"] }),
  ).toContain("ไม่มี test ที่ตรงกับเงื่อนไข");
  expect(await messageFor("get_results", { runId: "../x" })).toContain(
    "ไม่ใช่ id",
  );
  const listed = JSON.parse((await call("list_tests")).text);
  expect(listed.problems.join("\n")).toContain("broken.probe.yaml:4");
  expect(listed.tests).toMatchObject([{ name: "home", lastResult: null }]);
});

it("passes on everything that a saved run knows", async () => {
  const id = "20261223-080000-aaaaaa";
  const startedAt = "2026-12-23T08:00:00.000Z";
  const test = {
    file: "tests/a.probe.yaml",
    name: "a",
    tags: [],
    browser: "webkit",
    status: "passed",
    startedAt,
    durationMs: 1,
    steps: [],
  };
  const step = {
    description: "click",
    file: "flows/login.flow.yaml",
    line: 7,
    column: 1,
    status: "failed",
    durationMs: 1,
    error: "ไม่พบปุ่ม",
    screenshots: [{ name: "x", path: "gone.png", automatic: true }],
  };
  const results = {
    version: 1,
    id,
    environment: "dev",
    status: "failed",
    startedAt,
    durationMs: 2,
    capture: {
      screenshots: "off",
      video: "off",
      network: false,
      storage: false,
    },
    tests: [
      { ...test, flaky: true, videoError: "ไม่มี ffmpeg" },
      { ...test, name: "b", status: "failed", error: "พัง", steps: [step] },
      { ...test, name: "c", status: "failed", error: "พังก่อนเริ่ม" },
    ],
  };
  const folder = join(dir, "probevia-results", id);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "results.json"), JSON.stringify(results));
  const { call } = await open();
  const { text } = await call("get_results", { runId: id });
  const summary = JSON.parse(text);
  expect(summary).toMatchObject({ environment: "dev", passed: 1, failed: 2 });
  expect(summary.tests[0]).toMatchObject({
    flaky: true,
    videoError: "ไม่มี ffmpeg",
  });
  expect(summary.tests[1]).toMatchObject({
    error: "พัง",
    failedStep: { number: 1, at: "flows/login.flow.yaml:7", error: "ไม่พบปุ่ม" },
    screenshots: [{ name: "x", path: join(folder, "gone.png") }],
  });
  expect(summary.tests[2]).not.toHaveProperty("failedStep");
});

it("runs in the chosen environment and lists tests that wait for review", async () => {
  await addTest(
    "draft",
    "env: [local]\nneedsReview: true\nsteps:\n  - goto: /\n",
  );
  const { call } = await open();
  const ran = await call("run_tests", { env: "local" });
  expect(await finished(call, ran.text)).toMatchObject({
    environment: "local",
  });
  const listed = JSON.parse((await call("list_tests")).text);
  expect(listed.tests).toMatchObject([
    { env: ["local"], needsReview: true, lastResult: { status: "passed" } },
  ]);
}, 60_000);
