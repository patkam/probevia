import { EventEmitter } from "node:events";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { type Driver, prepareRun, type RunEvents, run } from "../src/index.js";
import { project } from "./helpers.js";

async function runFlaky(
  files: Record<string, string>,
  retries: number,
  failures: string[],
) {
  const cwd = await project(files);
  const left = [...failures];
  let opened = 0;
  const driver: Driver = {
    open: async () => {
      opened += 1;
      return {
        execute: async (step) => {
          const path = "goto" in step ? step.goto : "";
          if (left[0] !== path) return;
          left.shift();
          throw new Error(`${path} broke, attempt ${opened}`);
        },
        screenshot: async () => Buffer.from("png"),
        close: async () => {},
      };
    },
  };
  const events: RunEvents = new EventEmitter();
  const seen: string[] = [];
  events.on("testStart", ({ name }) => seen.push(`start ${name}`));
  events.on("testRetry", (_failed, attempt, attempts) =>
    seen.push(`retry ${attempt}/${attempts}`),
  );
  events.on("testEnd", ({ status }) => seen.push(status));
  const prepared = await prepareRun({ cwd, overrides: { retries } });
  const result = await run(prepared, driver, { events });
  const assets = join(result.dir, "assets");
  const pictures = await readdir(assets, { recursive: true }).catch(() => []);
  return {
    result,
    seen,
    opened,
    pictures: pictures.filter((name) => name.endsWith(".png")),
  };
}

const a = "https://a.example/";
const b = "https://b.example/";
const two = {
  "tests/a.probe.yaml": `name: a\nsteps:\n  - goto: ${a}\n  - goto: ${b}\n`,
};

it("calls a test flaky when a later attempt passes", async () => {
  const { result, seen, opened, pictures } = await runFlaky(two, 2, [b]);
  expect(result.status).toBe("passed");
  expect(result.tests[0]).toMatchObject({
    status: "passed",
    flaky: true,
    attempts: [
      {
        status: "failed",
        error: `${b} broke, attempt 1`,
        errorAt: { line: 4, column: 5 },
      },
      { status: "passed" },
    ],
  });
  expect(result.tests[0]).not.toHaveProperty("error");
  expect(result.tests[0]?.attempts?.[1]).not.toHaveProperty("errorAt");
  expect(result.tests[0]?.steps).toHaveLength(2);
  expect(seen).toEqual(["start a", "retry 2/3", "passed"]);
  expect(opened).toBe(2);
  expect(pictures).toEqual([]);
});

it("fails when every attempt fails, and keeps the last pictures", async () => {
  const { result, opened, pictures } = await runFlaky(two, 2, [a, a, b]);
  expect(result.status).toBe("failed");
  expect(opened).toBe(3);
  expect(result.tests[0]).toMatchObject({
    status: "failed",
    error: `${b} broke, attempt 3`,
  });
  expect(result.tests[0]).not.toHaveProperty("flaky");
  expect(result.tests[0]?.attempts?.map(({ status }) => status)).toEqual([
    "failed",
    "failed",
    "failed",
  ]);
  expect(pictures).toEqual([expect.stringMatching(/02-failed\.png$/)]);
});

it("runs once by default, and again only for the test that failed", async () => {
  const once = await runFlaky(two, 0, [a]);
  expect(once.opened).toBe(1);
  expect(once.result.tests[0]).not.toHaveProperty("attempts");
  const other = {
    "tests/b.probe.yaml": "name: b\nsteps:\n  - goto: https://c.example\n",
  };
  const { seen } = await runFlaky({ ...two, ...other }, 1, [a]);
  expect(seen).toEqual(["start a", "retry 2/2", "passed", "start b", "passed"]);
});

it("runs the code of a TypeScript test again, and points at its error", async () => {
  const { result } = await runFlaky(
    {
      "tests/a.probe.ts":
        'import { test } from "@probevia/test";\nlet runs = 0;\ntest("a", () => {\n  runs += 1;\n  if (runs === 1) throw new Error("first");\n});\n',
    },
    1,
    [],
  );
  expect(result.tests[0]).toMatchObject({
    flaky: true,
    attempts: [{ error: "first", errorAt: { line: 5 } }, {}],
  });
});
