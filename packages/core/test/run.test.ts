import { EventEmitter } from "node:events";
import { readdir, readFile, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Step } from "@probevia/schema";
import { describe, expect, it, vi } from "vitest";
import {
  type Driver,
  type DriverSession,
  defaultSettings,
  type PreparedRun,
  prepareRun,
  type ResolvedSettings,
  type RunEvents,
  run,
  safeFileName,
} from "../src/index.js";
import { project } from "./helpers.js";

async function prepare(steps: string) {
  const cwd = await project({
    ".env": "QA_PASSWORD=pa55word\n",
    "tests/a.probe.yaml": `name: a\nsteps:\n${steps}`,
  });
  return prepareRun({ cwd, overrides: { timeout: "30ms" } });
}

const screenshot: DriverSession["screenshot"] = async () => Buffer.from("png");

function fakeDriver(
  execute: (step: Step, signal: AbortSignal) => Promise<void> = async () => {},
) {
  const close = vi.fn(async () => {});
  const driver: Driver = {
    open: async () => ({
      execute: (step, { signal }) => execute(step, signal),
      screenshot,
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
    open: async () => ({ execute: async () => {}, screenshot, close: broken }),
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
    screenshot,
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
      screenshot,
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

describe("screenshots", () => {
  const threeSteps = "  - goto: /a\n  - screenshot: pa55word/1\n  - goto: /c\n";

  function pictures(failAt?: string) {
    const screenshot = vi.fn<DriverSession["screenshot"]>(async () =>
      Buffer.from("automatic"),
    );
    const driver: Driver = {
      open: async () => ({
        execute: async (step, context) => {
          if ("goto" in step && step.goto === failAt) throw new Error("no");
          if ("screenshot" in step) {
            await context.attachScreenshot(
              String(step.screenshot),
              Buffer.from("asked"),
            );
          }
        },
        screenshot,
        close: async () => {},
      }),
    };
    return { driver, screenshot };
  }

  const threeStepsOnSite = threeSteps
    .replaceAll("/", "https://a.example/")
    .replace("pa55wordhttps://a.example/1", "pa55word/1");

  async function prepareWith(
    screenshots: ResolvedSettings["capture"]["screenshots"],
    steps = threeStepsOnSite,
  ) {
    const cwd = await project({
      ".env": "QA_PASSWORD=pa55word\n",
      "tests/a.probe.yaml": `name: a\nsteps:\n${steps}`,
    });
    return prepareRun({ cwd, overrides: { capture: { screenshots } } });
  }

  const namesOf = (result: Awaited<ReturnType<typeof run>>) =>
    result.tests[0]?.steps.map(({ screenshots }) =>
      screenshots.map(({ path }) => path),
    );
  const folder = "assets/01-a-chromium";
  const asked = `${folder}/02-••••-1.png`;
  const failAt = "https://a.example/c";

  it.each([
    ["off", [[], [asked], []]],
    ["on-failure", [[], [asked], [`${folder}/03-failed.png`]]],
    [
      "every-step",
      [[`${folder}/01-after.png`], [asked], [`${folder}/03-failed.png`]],
    ],
  ] as const)("follow the mode %s", async (mode, expected) => {
    const { driver, screenshot } = pictures(failAt);
    const result = await run(await prepareWith(mode), driver);
    expect(namesOf(result)).toEqual(expected);
    expect(await readFile(join(result.dir, asked), "utf8")).toBe("asked");
    if (mode === "every-step") {
      expect(screenshot.mock.calls.map(([{ settleMs }]) => settleMs)).toEqual([
        500, 0,
      ]);
    }
  });

  it("do not fail a test when they cannot be taken", async () => {
    const { driver, screenshot } = pictures();
    screenshot.mockRejectedValue(new Error("pa55word crashed"));
    const result = await run(await prepareWith("every-step"), driver);
    expect(result.status).toBe("passed");
    expect(result.tests[0]?.steps[0]).toMatchObject({
      screenshots: [],
      screenshotError: "•••• crashed",
    });
  });

  const goto = "  - goto: https://a.example\n";
  const expectText = "  - expect: { text: a }\n";

  it("are shared by a step and the quick checks after it", async () => {
    const { driver, screenshot } = pictures();
    const steps = `${goto}${expectText}${expectText}${goto}`;
    const result = await run(await prepareWith("every-step", steps), driver);
    expect(namesOf(result)).toEqual(
      ["01", "02", "03", "04"].map((order) => [`${folder}/${order}-after.png`]),
    );
    expect(screenshot).toHaveBeenCalledTimes(2);
  });

  it("are taken while a slow check waits, and again after it", async () => {
    const taken: string[] = [];
    const driver: Driver = {
      open: async () => ({
        execute: async (step) => {
          if ("expect" in step) await sleep(150);
          taken.push(Object.keys(step)[0] ?? "");
        },
        screenshot: async () => {
          taken.push("picture");
          return Buffer.from("png");
        },
        close: async () => {},
      }),
    };
    const steps = `${goto}${expectText}`;
    await run(await prepareWith("every-step", steps), driver);
    expect(taken).toEqual(["goto", "picture", "expect", "picture"]);
  });
});

describe("run folder", () => {
  const withKeep = (prepared: PreparedRun, keepRuns: number) => {
    prepared.project.config.settings.keepRuns = keepRuns;
    return prepared;
  };

  it("is new for each run, and only old runs are removed", async () => {
    const prepared = withKeep(await prepare(twoSteps), 2);
    const { resultsDir } = prepared.project.config.settings;
    const old = ["20200101-000000-aaaaaa", "20200102-000000-bbbbbb"];
    const cwd = dirname(resultsDir);
    await project({}, resultsDir);
    for (const name of [...old, "my-notes"]) {
      await project({ "report.html": "" }, join(resultsDir, name));
    }
    const { driver } = fakeDriver();
    const { id, dir } = await run(prepared, driver);
    const folder = basename(dir);
    expect(id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(folder).toMatch(new RegExp(`^\\d{8}-\\d{6}-${id.slice(0, 6)}$`));
    expect(dirname(dir)).toBe(join(cwd, "probevia-results"));
    expect((await readdir(resultsDir)).sort()).toEqual(
      [old[1], folder, "my-notes"].sort(),
    );
    await run(withKeep(prepared, 1), driver);
    const left = await readdir(resultsDir);
    expect(left).toHaveLength(2);
    expect(left).toContain("my-notes");
    await rm(resultsDir, { recursive: true });
  });

  it("keeps 50 runs unless told otherwise", () => {
    expect(defaultSettings.keepRuns).toBe(50);
  });

  it("uses names that every system accepts", () => {
    expect(safeFileName("a/b: c?")).toBe("a-b- c-");
    expect(safeFileName("...")).toBe("-");
    expect([...safeFileName("ก".repeat(300))]).toHaveLength(80);
  });
});
