import { EventEmitter } from "node:events";
import type { Step } from "@probevia/schema";
import { expect, it, vi } from "vitest";
import { type Driver, prepareRun, type RunEvents, run } from "../src/index.js";
import { project } from "./helpers.js";

async function prepare(steps: string) {
  const cwd = await project({
    ".env": "QA_PASSWORD=pa55word\n",
    "tests/a.probe.yaml": `name: a\nsteps:\n${steps}`,
  });
  return prepareRun({ cwd, overrides: { timeout: "30ms" } });
}

function fakeDriver(
  execute: (step: Step, signal: AbortSignal) => Promise<void> = async () => {},
) {
  const close = vi.fn(async () => {});
  const driver: Driver = {
    open: async () => ({
      execute: (step, { signal }) => execute(step, signal),
      close,
    }),
  };
  return { driver, close };
}

const twoSteps = "  - goto: https://a.example\n  - goto: https://b.example\n";

it("passes when every step passes", async () => {
  const { driver, close } = fakeDriver();
  const result = await run(await prepare(twoSteps), driver);
  expect(result.status).toBe("passed");
  expect(result.tests[0]?.steps.map(({ status }) => status)).toEqual([
    "passed",
    "passed",
  ]);
  expect(close).toHaveBeenCalledOnce();
});

it("stops at the first failure, hides secrets and closes", async () => {
  const { driver, close } = fakeDriver(async () => {
    throw new Error("pa55word is wrong");
  });
  const result = await run(await prepare(twoSteps), driver);
  expect(result.status).toBe("failed");
  expect(result.tests[0]).toMatchObject({
    status: "failed",
    error: "•••• is wrong",
    steps: [
      { status: "failed", position: { line: 3, column: 5 } },
      { status: "skipped", position: { line: 4, column: 5 } },
    ],
  });
  expect(close).toHaveBeenCalledOnce();
});

it("fails a step that hangs, and tells the driver to stop", async () => {
  let aborted = false;
  const { driver } = fakeDriver(
    (_step, signal) =>
      new Promise(() => {
        signal.addEventListener("abort", () => {
          aborted = true;
        });
      }),
  );
  const steps = "  - goto: https://a.example\n    timeout: 10ms\n";
  const result = await run(await prepare(steps), driver);
  expect(result.tests[0]?.error).toBe("เกินเวลา 10 ms");
  expect(aborted).toBe(true);
});

it("does not count a deliberate wait as a timeout", async () => {
  const { driver } = fakeDriver(
    () => new Promise((resolve) => setTimeout(resolve, 60)),
  );
  const result = await run(await prepare("  - wait: 500ms\n"), driver);
  expect(result.status).toBe("passed");
});

it("fails when the driver cannot open or close", async () => {
  const prepared = await prepare(twoSteps);
  const broken = async () => {
    throw "no browser";
  };
  const unopened = await run(prepared, { open: broken });
  expect(unopened.tests[0]).toMatchObject({ error: "no browser", steps: [] });
  const unclosed = await run(prepared, {
    open: async () => ({ execute: async () => {}, close: broken }),
  });
  expect(unclosed.status).toBe("failed");
});

it("reports progress, and which fallback locator was used", async () => {
  const seen: string[] = [];
  const events: RunEvents = new EventEmitter();
  events.on("testStart", ({ name }) => seen.push(`start ${name}`));
  events.on("stepEnd", ({ status, usedFallback }) =>
    seen.push(`${status} ${usedFallback}`),
  );
  events.on("testEnd", ({ status }) => seen.push(`end ${status}`));
  events.on("runEnd", ({ status }) => seen.push(`run ${status}`));
  const open = vi.fn<Driver["open"]>(async () => ({
    execute: async (_step, context) => context.usedFallback('css "#a"'),
    close: async () => {},
  }));
  const prepared = await prepare("  - goto: https://a.example\n");
  await run(prepared, { open }, { events, headed: true });
  expect(seen).toEqual([
    "start a",
    'passed css "#a"',
    "end passed",
    "run passed",
  ]);
  expect(open.mock.calls[0]?.[0]).toMatchObject({
    headed: true,
    testFile: prepared.tests[0]?.file,
  });
});

it("opens each browser of a test and keeps the results apart", async () => {
  const cwd = await project({
    "tests/a.probe.yaml":
      "name: a\nbrowsers: [chromium, firefox]\nsteps:\n  - goto: https://a.example\n",
  });
  const result = await run(await prepareRun({ cwd }), {
    open: async ({ browser }) => ({
      execute: async () => {
        if (browser === "firefox") throw new Error("x");
      },
      close: async () => {},
    }),
  });
  expect(result.status).toBe("failed");
  expect(
    result.tests.map(({ browser, status }) => `${browser} ${status}`),
  ).toEqual(["chromium passed", "firefox failed"]);
});

it("prefers the driver's own explanation of a timeout", async () => {
  const { driver } = fakeDriver(
    (_step, signal) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new Error("ไม่พบปุ่ม")));
      }),
  );
  const result = await run(await prepare(twoSteps), driver);
  expect(result.tests[0]?.error).toBe("ไม่พบปุ่ม");
});
