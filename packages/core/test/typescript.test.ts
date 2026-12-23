import { symlink } from "node:fs/promises";
import { join } from "node:path";
import type { Settings, Step } from "@probevia/schema";
import { describe, expect, it } from "vitest";
import {
  type Driver,
  defineTest,
  findFlowUsage,
  formatDiagnostic,
  prepareRun,
  run,
  test,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `version: 1
name: shop
targets: { web: { baseUrl: https://a.example } }
environments: { dev: { variables: { word: หูฟัง } } }
`;
const login = `name: เข้าสู่ระบบ
params: { user: qa }
steps:
  - goto: /login
  - type: { into: { label: a }, text: "\${user}" }
`;
const header = 'import { defineTest, test } from "@probevia/test";\n';

async function shop(files: Record<string, string>) {
  return project({
    "probevia.config.yaml": config,
    "flows/login.flow.yaml": login,
    ...files,
  });
}

async function problems(content: string, rest: Record<string, string> = {}) {
  const cwd = await shop({ "tests/a.probe.ts": header + content, ...rest });
  const found = await failure(() => prepareRun({ cwd }));
  return found.map((diagnostic) => formatDiagnostic(diagnostic, cwd));
}

async function runFile(
  content: string,
  {
    failOn,
    settings = {},
    files = {},
    env = {},
  }: {
    failOn?: string;
    settings?: Settings;
    files?: Record<string, string>;
    env?: Record<string, string>;
  } = {},
) {
  const cwd = await shop({ "tests/a.probe.ts": header + content, ...files });
  const executed: Step[] = [];
  let opened = 0;
  const driver: Driver = {
    open: async () => {
      opened += 1;
      return {
        execute: async (step) => {
          executed.push(step);
          if (JSON.stringify(step) === failOn) throw new Error("step broke");
        },
        screenshot: async () => Buffer.from("png"),
        saveState: async () => "state",
        close: async () => {},
      };
    },
  };
  const prepared = await prepareRun({
    cwd,
    overrides: settings,
    processEnv: env,
  });
  const result = await run(prepared, driver);
  const file = join(cwd, "tests/a.probe.ts");
  return { result, executed, file, opened: () => opened };
}

describe("defineTest", () => {
  it("gives the same steps as YAML, each with its own line", async () => {
    const cwd = await shop({
      "tests/a.probe.ts": `${header}type Extra = { tags: string[] };
const extra: Extra = { tags: ["smoke"] };
export default defineTest({
  name: "t",
  ...extra,
  steps: [
    { goto: "/\${word}" },
    { use: "login", with: { user: "admin" } } as const,
    {
      press: "Enter",
    },
  ],
});
`,
      "tests/b.probe.yaml":
        'name: t\ntags: [smoke]\nsteps:\n  - goto: "/${word}"\n  - use: login\n    with: { user: admin }\n  - press: Enter\n',
    });
    const { tests } = await prepareRun({ cwd });
    expect(tests[0]?.steps).toEqual(tests[1]?.steps);
    expect(tests[0]?.tags).toEqual(["smoke"]);
    expect(
      tests[0]?.positions.map(({ line, calls }) => [line, calls[0]?.line]),
    ).toEqual([
      [8, undefined],
      [4, 9],
      [5, 9],
      [10, undefined],
    ]);
  });

  it("points at the line of a mistake", async () => {
    expect(
      await problems(`defineTest({
  name: "t",
  steps: [
    { goto: "/" },
    { clik: { text: "a" } },
    { goto: "/\${wrd}" },
  ],
} as never);
`),
    ).toEqual(['tests/a.probe.ts:6:7 step "clik" ไม่รู้จัก หมายถึง "click" ใช่ไหม']);
    expect(
      await problems(
        'defineTest({\n  name: "t",\n  steps: [{ goto: "/${wrd}" }],\n});\n',
      ),
    ).toEqual([
      'tests/a.probe.ts:4:19 variable "wrd" ไม่มีค่า หมายถึง "word" ใช่ไหม',
    ]);
  });

  it("points as near as it can when the steps are made by code", async () => {
    const [found] = await problems(
      'const steps = [1].map(() => ({ clik: "a" }));\ndefineTest({ name: "t", steps } as never);\n',
    );
    expect(found).toMatch(/^tests\/a\.probe\.ts:3:25 step "clik"/);
    const [spread] = await problems(
      'const steps = [{ clik: "a" }];\ndefineTest({ name: "t", steps: [...steps] } as never);\n',
    );
    expect(spread).toMatch(/^tests\/a\.probe\.ts:3:32 step "clik"/);
    const [whole] = await problems(
      'const content = { name: "t", steps: [{ clik: "a" }] };\n  defineTest(content as never);\n',
    );
    expect(whole).toMatch(/^tests\/a\.probe\.ts:3:3 step "clik"/);
  });
});

describe("test", () => {
  it("runs code between steps, and records where each was called", async () => {
    const { result, executed, file } = await runFile(
      `
import { search } from "./helper";
test("loop", { variables: { size: 2 } }, async (p) => {
  for (const word of [p.variables.word, p.variables.size, "$" + "{x}"]) {
    await search(p, word as string);
  }
  if (p.browser === "chromium" && p.baseUrl) {
    await p.press("Enter", { timeout: "3s" });
  }
});
`,
      {
        files: {
          "tests/helper.ts":
            'import type { Probe } from "@probevia/test";\n\nexport const search = (p: Probe, word: string) =>\n  p.goto(`/${word}`);\n',
        },
      },
    );
    expect(result.tests[0]).toMatchObject({ name: "loop", status: "passed" });
    expect(executed).toEqual([
      { goto: "/หูฟัง" },
      { goto: "/2" },
      { goto: "/${x}" },
      { press: "Enter", timeout: "3s" },
    ]);
    const positions = result.tests[0]?.steps.map(({ position }) => position);
    expect(positions?.[0]).toMatchObject({ line: 4, column: 5 });
    expect(positions?.[0]?.file).toMatch(/helper\.ts$/);
    expect(positions?.[3]).toMatchObject({ file, line: 9, column: 13 });
  });

  it("can hold several tests, and uses flows", async () => {
    const { result, executed } = await runFile(`
test("one", async (p) => { await p.use("login", { with: { user: "\${a}" } }); });
test("two", async () => {});
`);
    expect(result.tests.map(({ name, status }) => [name, status])).toEqual([
      ["one", "passed"],
      ["two", "passed"],
    ]);
    expect(executed.at(-1)).toMatchObject({ type: { text: "${a}" } });
    expect(result.tests[0]?.steps[0]?.position.calls).toMatchObject([
      { flow: "login", line: 3 },
    ]);
  });

  it("stops at a step that fails, even when the code goes on", async () => {
    const { result, executed } = await runFile(
      `test("t", async (p) => {
  await p.goto("/a").catch(() => {});
  await p.goto("/b");
});
`,
      { failOn: '{"goto":"/a"}' },
    );
    expect(executed).toHaveLength(1);
    expect(result.tests[0]).toMatchObject({
      status: "failed",
      error: "step broke",
      steps: [{ status: "failed", position: { line: 3 } }],
    });
    expect(result.tests[0]).not.toHaveProperty("errorAt");
  });

  it("keeps the order of steps that are not awaited", async () => {
    const { result, executed } = await runFile(
      'test("t", (p) => { p.goto("/a"); p.goto("/b"); p.goto("/c"); });\n',
      { failOn: '{"goto":"/b"}' },
    );
    expect(executed).toEqual([{ goto: "/a" }, { goto: "/b" }]);
    expect(result.status).toBe("failed");
  });

  it("points at the line of an error in the code, and hides secrets", async () => {
    const { result, file } = await runFile(
      `test("t", async (p) => {
  const secret: string = p.env.API_TOKEN ?? "";
  throw new Error(secret + " refused");
});
`,
      { env: { API_TOKEN: "t0ken-value" } },
    );
    expect(result.tests[0]).toMatchObject({
      status: "failed",
      error: "•••• refused",
      errorAt: { file, line: 4, column: 9 },
      steps: [],
    });
  });

  it("points at a call with a wrong value", async () => {
    const { result } = await runFile(
      'test("t", async (p) => {\n  p.click({ txt: "a" } as never);\n});\n',
    );
    expect(result.tests[0]).toMatchObject({
      error: expect.stringContaining('"txt"'),
      errorAt: { line: 3, column: 5 },
    });
    const flow = await runFile(
      'test("t", async (p) => {\n  await p.use("logn");\n});\n',
    );
    expect(flow.result.tests[0]).toMatchObject({
      error: expect.stringContaining('ไม่มี reusable steps "logn"'),
      errorAt: { line: 3, column: 11 },
    });
  });

  it("reuses a kept login, and runs again when it has expired", async () => {
    const twice = ["one", "two"]
      .map(
        (name) =>
          `test("${name}", async (p) => {\n  await p.use("login");\n  await p.goto("/x");\n});\n`,
      )
      .join("");
    const settings = { keepSession: ["login"] };
    const { result, executed } = await runFile(twice, { settings });
    expect(result.tests.map(({ session }) => session?.state)).toEqual([
      "created",
      "reused",
    ]);
    expect(executed).toHaveLength(4);
    const failing = await runFile(twice, {
      settings,
      failOn: '{"goto":"/x"}',
    });
    expect(failing.result.tests.map(({ session }) => session?.state)).toEqual([
      "created",
      "renewed",
    ]);
    expect(failing.opened()).toBe(3);
  });

  it("refuses a step after the test has ended", async () => {
    const { result } = await runFile(
      'test("t", (p) => { Reflect.set(globalThis, "lateProbe", p); });\n',
    );
    const probe = Reflect.get(globalThis, "lateProbe");
    await expect(probe.goto("/")).rejects.toThrow("หลัง test จบแล้ว");
    expect(result.status).toBe("passed");
  });
});

describe("a file that cannot be loaded", () => {
  it.each([
    ["wrong syntax", "const a: number = ;\n", /^tests\/a\.probe\.ts:2:19 /],
    ["an enum", "enum A { B }\n", /:2:1 .*ใช้ object แทน enum$/],
    ["a repeated name", "let a = 1;\nlet a = 2;\n", /:3:5 TypeScript ผิดรูปแบบ/],
    ["an error", 'const a = 1;\nthrow new Error("boom");\n', /:3:7 .*boom$/],
    ["a missing import", 'import "./none";\n', /^tests\/a\.probe\.ts .*none/],
    ["something else thrown", 'throw "plain";\n', /plain$/],
    ["no test", "export {};\n", /ไม่มี test ในไฟล์/],
    ["no function", 'test("a", {} as never);\n', /:2:1 .*ต้องมีฟังก์ชัน/],
    [
      "an unknown option",
      'test("a", { tagz: ["a"] } as never, () => {});\n',
      /:2:13 field "tagz" ไม่รู้จัก หมายถึง "tags"/,
    ],
    ["an empty name", 'test("", () => {});\n', /:2:6 "name" ต้องไม่ว่าง/],
    [
      "two tests with one name",
      'test("a", () => {});\ntest("a", () => {});\n',
      /:3:6 ชื่อ test "a" ซ้ำกัน/,
    ],
  ])("because of %s, shows the place", async (_reason, content, expected) => {
    const [found] = await problems(content);
    expect(found).toMatch(expected);
  });

  it("points into the helper that is wrong", async () => {
    const [found] = await problems('import "./helper.js";\n', {
      "tests/helper.ts": "\nconst a = 2 2;\n",
    });
    expect(found).toMatch(/^tests\/helper\.ts:2:13 /);
  });
});

it("reads a file again after it changed", async () => {
  const named = (name: string) => `${header}test("${name}", () => {});\n`;
  const cwd = await shop({ "tests/a.probe.ts": named("old") });
  await prepareRun({ cwd });
  await project({ "tests/a.probe.ts": named("new") }, cwd);
  expect((await prepareRun({ cwd })).tests[0]?.name).toBe("new");
});

it("shows the path that was asked for when a folder is a symlink", async () => {
  const cwd = await shop({
    "tests/a.probe.ts": `${header}test("a", { tagz: 1 } as never, () => {});\n`,
  });
  const link = join(await project(), "link");
  await symlink(cwd, link, "junction");
  const [found] = await failure(() => prepareRun({ cwd: link }));
  expect(found).toMatchObject({
    file: join(link, "tests/a.probe.ts"),
    line: 2,
    column: 13,
  });
});

it("shows the closest symlink when one folder is reached through two", async () => {
  const outer = await project({
    "shop/probevia.config.yaml": config,
    "shop/tests/a.probe.ts": `${header}test("a", { tagz: 1 } as never, () => {});\n`,
  });
  const links = await project();
  await symlink(outer, join(links, "outer"), "junction");
  await symlink(join(outer, "shop"), join(links, "inner"), "junction");
  for (const cwd of [join(links, "outer/shop"), join(links, "inner")]) {
    const [found] = await failure(() => prepareRun({ cwd }));
    expect(found).toMatchObject({ file: join(cwd, "tests/a.probe.ts") });
  }
});

it("works in a CommonJS package", async () => {
  const cwd = await shop({
    "package.json": '{ "type": "commonjs" }',
    "tests/a.probe.ts": `${header}import { name } from "./name.ts";\ntest(name, () => {});\n`,
    "tests/name.ts": 'export const name: string = "from helper";\n',
  });
  expect((await prepareRun({ cwd })).tests[0]?.name).toBe("from helper");
});

it("can only be used by a run", () => {
  expect(() => test("a", () => {})).toThrow("probevia run");
  expect(() => defineTest({ name: "a", steps: [{ goto: "/" }] })).toThrow();
});

it("finds flows used in TypeScript without running the file", async () => {
  const cwd = await shop({
    "tests/a.probe.ts": `${header}throw new Error("not run");
defineTest({ name: "a", steps: [{ use: "login" }] });
test("b", async (p) => {
  await p.use("login");
  await p.use(name);
});
`,
    "tests/b.probe.ts": "const = 1;\n",
  });
  const { flows, unreadable } = await findFlowUsage(cwd);
  expect(flows[0]?.tests).toEqual([join(cwd, "tests/a.probe.ts")]);
  expect(flows[0]?.calledFrom.map(({ line }) => line)).toEqual([3, 5]);
  expect(unreadable).toHaveLength(1);
});
