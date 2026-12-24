import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  lastResults,
  lastResultsOf,
  readOverview,
  readSecretStatus,
  surveyTests,
} from "../src/index.js";
import { project } from "./helpers.js";

it("lists tests without running their code", async () => {
  const dir = await project({
    "tests/a.probe.yaml":
      "name: ค้นหา\ntags: [smoke]\nbrowsers: [firefox]\nbeforeEach:\n  - use: seed\nsteps:\n  - goto: https://example.com\n",
    "tests/cart/b.probe.yaml":
      "name: ตะกร้า\nneedsReview: true\nsteps:\n  - shell: { run: echo hi }\n",
    "tests/cart/c.probe.ts": `import { test, defineTest } from "@probevia/test";
globalThis.probeviaRan = true;
test("หนึ่ง", { tags: ["api", tag] }, async (p) => { await p.shell({ run: "x" }); });
defineTest({ name: "สอง", tags: more, steps: [] });
test(\`\${name}\`, async () => {});
other("x"); a.b("y");
`,
    "tests/broken.probe.yaml": "name: x\n",
    "flows/seed.flow.yaml":
      "name: seed\nsteps:\n  - shell: { run: echo seed }\n",
  });
  const { tests, problems } = await surveyTests(dir);
  expect(tests).toMatchObject([
    {
      file: "tests/a.probe.yaml",
      suite: "",
      name: "ค้นหา",
      tags: ["smoke"],
      browsers: ["firefox"],
      steps: [{ phase: "beforeEach" }, { phase: "steps" }],
      runsCommands: true,
    },
    { suite: "cart", name: "ตะกร้า", needsReview: true, runsCommands: true },
    { name: "หนึ่ง", tags: ["api"], written: "typescript", runsCommands: true },
    { name: "สอง", tags: [] },
    { name: "c", tags: [] },
  ]);
  expect(problems).toHaveLength(1);
  expect(globalThis).not.toHaveProperty("probeviaRan");
});

it("finds a command step that is written as an object", async () => {
  const dir = await project({
    "tests/a.probe.ts": `defineTest({ name: "a", steps: [{ shell: { run: "x" } }] });`,
    "tests/b.probe.ts": `test("b", async (p) => { await p["shell"]({}); });`,
  });
  const { tests } = await surveyTests(dir);
  expect(tests.map(({ runsCommands }) => runsCommands)).toEqual([true, true]);
});

it("says where each secret is used, and where it has no value", async () => {
  const dir = await project({
    "tests/a.probe.yaml": "text: ${env.QA_PASSWORD} ${env.QA_USER}",
    ".env": "QA_USER=me",
    ".env.staging": "QA_PASSWORD=very-secret",
  });
  const config = {
    version: 1 as const,
    name: "${env.TITLE}",
    environments: { dev: { variables: { pin: "${env.PIN}" } }, staging: {} },
  };
  const both = ["dev", "staging"];
  const nowhere = { ownIn: [], missingIn: [], isOnComputer: false };
  expect(await readSecretStatus(dir, config, { TITLE: "x" })).toEqual([
    { ...nowhere, name: "PIN", usedIn: ["dev"], missingIn: ["dev"] },
    {
      ...nowhere,
      name: "QA_PASSWORD",
      usedIn: both,
      ownIn: ["staging"],
      missingIn: ["dev"],
    },
    { ...nowhere, name: "QA_USER", usedIn: both },
    { ...nowhere, name: "TITLE", usedIn: both, isOnComputer: true },
  ]);
  const { environments: _, ...single } = config;
  expect(await readSecretStatus(dir, single, {})).toMatchObject([
    { name: "QA_PASSWORD", missingIn: [""] },
    { name: "QA_USER", missingIn: [] },
    { name: "TITLE", missingIn: [""] },
  ]);
});

it("gives the newest result of each test, failed if any browser failed", async () => {
  const dir = await project();
  const save = async (id: string, tests: [string, string][]) => {
    await mkdir(join(dir, id));
    const startedAt = "2026-12-23T00:00:00.000Z";
    const results = {
      version: 1,
      id,
      status: "passed",
      startedAt,
      durationMs: 1,
      capture: {
        screenshots: "off",
        video: "off",
        network: false,
        storage: false,
      },
      tests: tests.map(([name, status]) => ({
        file: "a",
        name,
        status,
        tags: [],
        browser: "chromium",
        startedAt,
        durationMs: 1,
        steps: [],
      })),
    };
    await writeFile(join(dir, id, "results.json"), JSON.stringify(results));
  };
  await save("20261223-000001-aaaaaa", [
    ["one", "failed"],
    ["two", "passed"],
  ]);
  await save("20261223-000002-aaaaaa", [
    ["one", "failed"],
    ["one", "passed"],
  ]);
  await save("20261223-000003-aaaaaa", []);
  await writeFile(join(dir, "20261223-000003-aaaaaa", "results.json"), "{");
  const last = await lastResults(dir);
  expect(last("a", "one")).toMatchObject({
    status: "failed",
    runId: "20261223-000002-aaaaaa",
  });
  expect(last("a", "two")?.status).toBe("passed");
  expect(last("a", "three")).toBeUndefined();
});

it("finds the results of tests whose names are made in code", async () => {
  const id = "20261223-000001-aaaaaa";
  const startedAt = "2026-12-23T00:00:01.000Z";
  const file = "tests/a.probe.ts";
  const result = (name: string, status: string, second: number) => ({
    file,
    name,
    status,
    tags: [],
    browser: "chromium",
    startedAt: `2026-12-23T00:00:0${second}.000Z`,
    durationMs: 1,
    steps: [],
  });
  const results = {
    version: 2,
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
    tests: [
      result("fixed", "passed", 1),
      result("row one", "failed", 2),
      result("row two", "passed", 3),
    ],
  };
  const dir = await project({
    [file]:
      'test("fixed", () => {});\ntest("not yet", () => {});\nfor (const row of rows) test(`row ${row}`, () => {});\n',
    "tests/b.probe.ts": "test(`row ${one}`, () => {});\n",
    [`results/${id}/results.json`]: JSON.stringify(results),
  });
  const resultsDir = join(dir, "results");
  const { tests } = await surveyTests(dir);
  const last = await lastResultsOf(resultsDir, tests);
  expect(tests.map((test) => last.get(test)?.status)).toEqual([
    "passed",
    undefined,
    "failed",
    undefined,
  ]);
  const overview = await readOverview(dir, resultsDir, new Date(startedAt));
  expect(overview.neverRun).toEqual([
    { file, name: "not yet" },
    { file: "tests/b.probe.ts", name: "b" },
  ]);
  expect(overview.tests.map(({ name }) => name)).toEqual([
    "fixed",
    "row one",
    "row two",
  ]);
});
