import { EventEmitter } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import type { Step } from "@probevia/schema";
import { describe, expect, it, vi } from "vitest";
import {
  type Driver,
  lastResults,
  prepareRun,
  type RunEvents,
  run,
} from "../src/index.js";
import { project } from "./helpers.js";

const forever = () => new Promise<void>(() => {});

function fakeDriver(execute: (step: Step) => Promise<void>) {
  const close = vi.fn(async () => {});
  const open = vi.fn<Driver["open"]>(async () => ({
    execute,
    screenshot: async () => Buffer.from("png"),
    close,
  }));
  return { driver: { open }, open, close };
}

async function prepare(files: Record<string, string>, retries = 0) {
  const cwd = await project(files);
  const overrides = { timeout: "20s", retries };
  return prepareRun({ cwd, overrides });
}

const outline = (steps: { status: string }[] = []) =>
  steps.map(({ status }) => status).join(" ");

const web = "https://a.example";

describe("stopping a run", () => {
  it("ends the step at once, keeps the results and leaves out the rest", async () => {
    const prepared = await prepare(
      {
        "tests/a.probe.yaml": `name: a\nsteps:\n  - goto: ${web}\n  - goto: ${web}/slow\n  - wait: 1s\nafterEach:\n  - goto: ${web}/clean\n`,
        "tests/b.probe.yaml": `name: b\nsteps:\n  - goto: ${web}\n`,
      },
      2,
    );
    const controller = new AbortController();
    const { driver, open, close } = fakeDriver((step) => {
      if (!("goto" in step && step.goto.endsWith("/slow"))) {
        return Promise.resolve();
      }
      setTimeout(() => controller.abort(), 20);
      return forever();
    });
    const started = performance.now();
    const result = await run(prepared, driver, { signal: controller.signal });
    expect(performance.now() - started).toBeLessThan(2000);
    expect(result).toMatchObject({
      status: "failed",
      stopped: true,
      tests: [
        { name: "a", status: "failed", stopped: true, error: "หยุด run ก่อนจบ" },
      ],
    });
    expect(result.tests).toHaveLength(1);
    expect(outline(result.tests[0]?.steps)).toBe(
      "passed skipped skipped skipped",
    );
    expect(open).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it("closes a browser that was still opening", async () => {
    const prepared = await prepare({
      "tests/a.probe.yaml": `name: a\nsteps:\n  - goto: ${web}\n`,
    });
    const controller = new AbortController();
    const execute = vi.fn(async () => {});
    const { driver, close } = fakeDriver(execute);
    const result = await run(
      prepared,
      {
        open: async (options) => {
          controller.abort();
          await sleep(20);
          return driver.open(options);
        },
      },
      { signal: controller.signal },
    );
    expect(outline(result.tests[0]?.steps)).toBe("skipped");
    expect(execute).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it("starts nothing when it is stopped before the first test", async () => {
    const prepared = await prepare({
      "tests/a.probe.yaml": `name: a\nsteps:\n  - goto: ${web}\n`,
    });
    const { driver, open } = fakeDriver(async () => {});
    const signal = AbortSignal.abort();
    const result = await run(prepared, driver, { signal });
    expect(result).toMatchObject({
      status: "failed",
      stopped: true,
      tests: [],
    });
    expect(open).not.toHaveBeenCalled();
  });

  it("kills a command", async () => {
    const prepared = await prepare({
      "tests/a.probe.yaml":
        "name: a\nsteps:\n  - shell: { run: 'node -e \"setTimeout(() => {}, 20000)\"' }\n",
    });
    const { driver } = fakeDriver(async () => {});
    const controller = new AbortController();
    const events: RunEvents = new EventEmitter();
    let started = 0;
    events.on("testStart", () => {
      started = performance.now();
      setTimeout(() => controller.abort(), 300);
    });
    const { signal } = controller;
    const result = await run(prepared, driver, { signal, events });
    expect(performance.now() - started).toBeLessThan(8000);
    expect(result.tests[0]).toMatchObject({ stopped: true });
  });

  it("ends a TypeScript test that waits on its own", async () => {
    const prepared = await prepare({
      "tests/a.probe.ts": `import { test } from "@probevia/test";
test("a", {}, async (p) => {
  await p.goto("${web}");
  await new Promise((resolve) => setTimeout(resolve, 20_000));
  await p.goto("${web}/later");
});
`,
    });
    const controller = new AbortController();
    const { driver, close } = fakeDriver(async () => {
      setTimeout(() => controller.abort(), 100);
    });
    const started = performance.now();
    const result = await run(prepared, driver, { signal: controller.signal });
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result.tests[0]).toMatchObject({
      stopped: true,
      error: "หยุด run ก่อนจบ",
    });
    expect(outline(result.tests[0]?.steps)).toBe("passed");
    expect(close).toHaveBeenCalledOnce();
  });

  it("does not log in again when a kept login is stopped", async () => {
    const steps = "steps:\n  - use: login\n";
    const prepared = await prepare({
      "flows/login.flow.yaml": `name: login\nkeepSession: true\nsteps:\n  - goto: ${web}/login\n`,
      "tests/a.probe.yaml": `name: a\n${steps}`,
      "tests/b.probe.yaml": `name: b\n${steps}  - goto: ${web}/slow\n`,
    });
    const controller = new AbortController();
    const open = vi.fn<Driver["open"]>(async () => ({
      execute: async (step) => {
        if (!("goto" in step && step.goto.endsWith("/slow"))) return;
        setTimeout(() => controller.abort(), 20);
        await forever();
      },
      screenshot: async () => Buffer.from("png"),
      saveState: async () => "state",
      close: async () => {},
    }));
    const { signal } = controller;
    const result = await run(prepared, { open }, { signal });
    expect(result.tests.map(({ stopped }) => stopped)).toEqual([
      undefined,
      true,
    ]);
    expect(open).toHaveBeenCalledTimes(2);
  });
});

it("does not take a stopped test as the last result", async () => {
  const report = (id: string, stopped: boolean) =>
    JSON.stringify({
      version: 1,
      id,
      status: stopped ? "failed" : "passed",
      startedAt: "2026-01-01T00:00:00.000Z",
      durationMs: 1,
      capture: {
        screenshots: "off",
        video: "off",
        network: false,
        storage: false,
      },
      tests: [
        {
          file: "tests/a.probe.yaml",
          name: "a",
          tags: [],
          browser: "chromium",
          status: stopped ? "failed" : "passed",
          ...(stopped ? { stopped } : {}),
          startedAt: "2026-01-01T00:00:00.000Z",
          durationMs: 1,
          steps: [],
        },
      ],
    });
  const older = "20260101-000000-aaaaaa";
  const newer = "20260102-000000-bbbbbb";
  const dir = await project({
    [`${older}/results.json`]: report(older, false),
    [`${newer}/results.json`]: report(newer, true),
  });
  const test = { file: "tests/a.probe.yaml", name: "a" };
  const last = await lastResults(dir);
  expect(last(test.file, test.name)?.runId).toBe(older);
});

it("sends pictures of the page while it runs", async () => {
  const prepared = await prepare({
    "tests/a.probe.yaml": `name: a\nsteps:\n  - goto: ${web}\n  - goto: ${web}/next\n`,
  });
  const events: RunEvents = new EventEmitter();
  const pictures: string[] = [];
  events.on("preview", (png) => pictures.push(Buffer.from(png).toString()));
  const { driver } = fakeDriver(() => sleep(5));
  await run(prepared, driver, { events });
  expect(pictures).toEqual(["png"]);
});

it("shows the last screen while a long step runs", async () => {
  const prepared = await prepare({
    "tests/a.probe.yaml": `name: a\nsteps:\n  - goto: ${web}\n  - goto: ${web}/next\n  - goto: ${web}/slow\n`,
  });
  const events: RunEvents = new EventEmitter();
  const shown: number[] = [];
  let done = 0;
  events.on("preview", () => shown.push(done));
  const { driver } = fakeDriver(async () => {
    if (done === 2) await sleep(900);
    done += 1;
  });
  await run(prepared, driver, { events });
  expect(shown).toEqual([1, 2]);
});
