import { join } from "node:path";
import type { Step } from "@probevia/schema";
import { expect, it } from "vitest";
import {
  type Driver,
  findFlowUsage,
  formatDiagnostic,
  prepareRun,
  run,
  type TestResult,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `version: 1
name: shop
targets: { web: { baseUrl: https://a.example } }
settings: { keepSession: [login] }
`;
const yaml = `name: t
beforeEach:
  - use: login
  - goto: /before
steps:
  - goto: /one
  - goto: /two
afterEach:
  - goto: /after
  - goto: /last
`;
const flow = "name: x\nsteps:\n  - goto: /login\n";

async function shop(files: Record<string, string>) {
  return project({
    "probevia.config.yaml": config,
    "flows/login.flow.yaml": flow,
    ...files,
  });
}

async function runFiles(
  files: Record<string, string>,
  broken: string[] = [],
  open = async () => {},
) {
  const cwd = await shop(files);
  const visited: string[] = [];
  const driver: Driver = {
    open: async () => {
      await open();
      return {
        execute: async (step: Step) => {
          const path = "goto" in step ? step.goto : "";
          visited.push(path);
          if (broken.includes(path)) throw new Error(`${path} broke`);
        },
        screenshot: async () => Buffer.from("png"),
        saveState: async () => "state",
        close: async () => {},
      };
    },
  };
  const result = await run(await prepareRun({ cwd }), driver);
  return { cwd, visited, tests: result.tests };
}

const outline = (test: TestResult | undefined) =>
  test?.steps.map(
    ({ step, phase = "test", status }) =>
      `${phase} ${"goto" in step ? step.goto : ""} ${status}`,
  );

it("runs the hooks around the steps of a YAML test", async () => {
  const { tests } = await runFiles({ "tests/a.probe.yaml": yaml });
  expect(tests[0]?.status).toBe("passed");
  expect(tests[0]?.session?.state).toBe("created");
  expect(outline(tests[0])).toEqual([
    "beforeEach /login passed",
    "beforeEach /before passed",
    "test /one passed",
    "test /two passed",
    "afterEach /after passed",
    "afterEach /last passed",
  ]);
  expect(tests[0]?.steps.map(({ position }) => position.line)).toEqual([
    3, 4, 6, 7, 9, 10,
  ]);
});

it("skips the test when beforeEach fails, and still cleans up", async () => {
  const { tests } = await runFiles({ "tests/a.probe.yaml": yaml }, ["/before"]);
  expect(tests[0]).toMatchObject({ status: "failed", error: "/before broke" });
  expect(outline(tests[0])).toEqual([
    "beforeEach /login passed",
    "beforeEach /before failed",
    "test /one skipped",
    "test /two skipped",
    "afterEach /after passed",
    "afterEach /last passed",
  ]);
});

it("cleans up after a failure, and keeps the first error", async () => {
  const { tests } = await runFiles({ "tests/a.probe.yaml": yaml }, [
    "/one",
    "/after",
  ]);
  expect(tests[0]?.error).toBe("/one broke");
  expect(outline(tests[0])?.slice(2)).toEqual([
    "test /one failed",
    "test /two skipped",
    "afterEach /after failed",
    "afterEach /last skipped",
  ]);
});

it("fails a test when only afterEach fails", async () => {
  const { tests } = await runFiles({ "tests/a.probe.yaml": yaml }, ["/last"]);
  expect(tests[0]).toMatchObject({ status: "failed", error: "/last broke" });
});

it("tries to open the browser once", async () => {
  let opened = 0;
  const { tests } = await runFiles(
    { "tests/a.probe.yaml": yaml },
    [],
    async () => {
      opened += 1;
      throw new Error("no browser");
    },
  );
  expect(opened).toBe(1);
  expect(tests[0]).toMatchObject({ error: "no browser", steps: [] });
});

const typescript = `import { afterEach, beforeEach, defineTest, test } from "@probevia/test";
beforeEach(async (p) => { await p.use("login"); });
beforeEach((p) => p.goto("/before"));
test("one", (p) => p.goto("/one"));
defineTest({
  name: "two",
  beforeEach: [{ goto: "/own-before" }],
  steps: [{ goto: "/two" }],
  afterEach: [{ goto: "/own-after" }],
});
afterEach(async (p) => { await p.goto("/after"); });
afterEach(async (p) => { await p.goto("/last"); });
`;

it("runs the hooks of a TypeScript file around each of its tests", async () => {
  const { tests } = await runFiles({ "tests/a.probe.ts": typescript });
  expect(tests.map(({ status }) => status)).toEqual(["passed", "passed"]);
  expect(outline(tests[0])).toEqual([
    "beforeEach /login passed",
    "beforeEach /before passed",
    "test /one passed",
    "afterEach /after passed",
    "afterEach /last passed",
  ]);
  expect(tests[1]?.session?.state).toBe("reused");
  expect(outline(tests[1])).toEqual([
    "beforeEach /login skipped",
    "beforeEach /before passed",
    "beforeEach /own-before passed",
    "test /two passed",
    "afterEach /own-after passed",
    "afterEach /after passed",
    "afterEach /last passed",
  ]);
});

it("does not call the test when a TypeScript hook fails", async () => {
  const { tests, visited } = await runFiles(
    { "tests/a.probe.ts": typescript },
    ["/before", "/after"],
  );
  expect(tests[0]?.error).toBe("/before broke");
  expect(visited).not.toContain("/one");
  expect(outline(tests[0])?.slice(-2)).toEqual([
    "afterEach /after failed",
    "afterEach /last passed",
  ]);
});

it("points at mistakes in hooks", async () => {
  const cwd = await shop({
    "tests/a.probe.yaml":
      "name: t\nbeforeEach:\n  - clik: { text: a }\nsteps:\n  - goto: /\nafterEach:\n  - goto: /${x}\n",
    "tests/b.probe.yaml": "name: t\nafterEach: []\nsteps:\n  - goto: /\n",
    "tests/c.probe.ts":
      'import { beforeEach } from "@probevia/test";\nbeforeEach([] as never);\n',
    "tests/d.probe.ts":
      'import { test } from "@probevia/test";\ntest("a", { beforeEach: [] } as never, () => {});\n',
  });
  const found = await failure(() => prepareRun({ cwd }));
  expect(found.map((item) => formatDiagnostic(item, cwd))).toEqual([
    'tests/a.probe.yaml:3:5 step "clik" ไม่รู้จัก หมายถึง "click" ใช่ไหม',
    'tests/b.probe.yaml:2:12 "afterEach" ต้องไม่ว่าง',
    expect.stringMatching(/^tests\/c\.probe\.ts:2:1 .*beforeEach ต้องมีฟังก์ชัน/),
    expect.stringMatching(/^tests\/d\.probe\.ts:2:13 field "beforeEach"/),
  ]);
  const missing = await shop({
    "tests/a.probe.yaml":
      "name: t\nsteps:\n  - goto: /\nafterEach:\n  - goto: /${x}\n",
  });
  const [variable] = await failure(() => prepareRun({ cwd: missing }));
  expect(variable).toMatchObject({ line: 5, column: 11 });
});

it("lets the test use a value that beforeEach saves", async () => {
  const cwd = await shop({
    "tests/a.probe.yaml":
      "name: t\nbeforeEach:\n  - shell: { run: x, saveAs: id }\nsteps:\n  - goto: /${id}\n",
  });
  const { tests } = await prepareRun({ cwd });
  expect(tests[0]?.steps).toEqual([{ goto: "/${id}" }]);
});

it("counts hooks as a use of a flow", async () => {
  const cwd = await shop({ "tests/a.probe.yaml": yaml });
  const { flows } = await findFlowUsage(cwd);
  expect(flows[0]?.calledFrom).toEqual([
    { file: join(cwd, "tests/a.probe.yaml"), line: 3, column: 5 },
  ]);
});
