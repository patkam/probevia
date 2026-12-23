import { join } from "node:path";
import { expect, it } from "vitest";
import {
  findFlowUsage,
  formatDiagnostic,
  parseFlow,
  prepareRun,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `version: 1
name: shop
targets: { web: { baseUrl: https://example.com } }
environments: { dev: { variables: { word: หูฟัง } } }
`;
const login = `name: เข้าสู่ระบบ
params:
  email: qa@example.com
  password:
steps:
  - goto: /login
  - type: { into: { label: a }, text: "\${email} \${password}" }
`;
const flow = (steps: string) => `name: x\nsteps:\n${steps}`;
const testFile = (steps: string, rest = "") =>
  `name: t\n${rest}steps:\n${steps}`;

async function shop(files: Record<string, string>) {
  return project({ "probevia.config.yaml": config, ...files });
}

async function problems(files: Record<string, string>) {
  const cwd = await shop(files);
  const found = await failure(() => prepareRun({ cwd }));
  return found.map((diagnostic) => formatDiagnostic(diagnostic, cwd));
}

it("puts the steps of a flow in the test, and remembers both places", async () => {
  const cwd = await shop({
    "flows/login.flow.yaml": login,
    "tests/a.probe.yaml": testFile(
      '  - use: login\n    with: { password: "${env.QA_PASSWORD}" }\n  - goto: /\n',
    ),
  });
  const processEnv = { QA_PASSWORD: "pa55word" };
  const { tests } = await prepareRun({ cwd, processEnv });
  expect(tests[0]?.steps).toEqual([
    { goto: "/login" },
    { type: { into: { label: "a" }, text: "qa@example.com pa55word" } },
    { goto: "/" },
  ]);
  const file = join(cwd, "tests/a.probe.yaml");
  const call = { flow: "login", name: "เข้าสู่ระบบ", file, line: 3, column: 5 };
  expect(tests[0]?.positions).toEqual([
    {
      file: join(cwd, "flows/login.flow.yaml"),
      line: 6,
      column: 5,
      calls: [call],
    },
    {
      file: join(cwd, "flows/login.flow.yaml"),
      line: 7,
      column: 5,
      calls: [call],
    },
    { file, line: 5, column: 5, calls: [] },
  ]);
});

it("passes values on to a flow in a folder, and keeps the names of each flow apart", async () => {
  const cwd = await shop({
    "flows/outer.flow.yaml":
      'name: x\nparams: { id: 1, own: 2 }\nsteps:\n  - use: admin/inner\n    with: { id: "<${id}>", count: 3 }\n    timeout: 3s\n',
    "flows/admin/inner.flow.yaml":
      'name: y\nparams: { id: , count: , size: "${word}" }\nsteps:\n  - goto: "/${id}/${count}/${size}/${mine}"\n  - goto: /b\n    timeout: 1s\n',
    "tests/a.probe.yaml": testFile(
      "  - use: outer\n    with: { id: 7 }\n",
      "variables: { mine: m }\n",
    ),
  });
  const { tests } = await prepareRun({ cwd });
  expect(tests[0]?.steps).toEqual([
    { goto: "/<7>/3/หูฟัง/m", timeout: "3s" },
    { goto: "/b", timeout: "1s" },
  ]);
  expect(tests[0]?.positions[0]?.calls.map(({ flow }) => flow)).toEqual([
    "outer",
    "admin/inner",
  ]);
});

it("does not show the params of a flow to the flows it uses", async () => {
  expect(
    await problems({
      "flows/outer.flow.yaml":
        "name: x\nparams: { own: 2 }\nsteps:\n  - use: inner\n",
      "flows/inner.flow.yaml": flow("  - goto: /${own}\n"),
      "tests/a.probe.yaml": testFile("  - use: outer\n"),
    }),
  ).toEqual([
    'flows/inner.flow.yaml:3:11 variable "own" ไม่มีค่า (เรียกจาก tests/a.probe.yaml:3:5)',
  ]);
});

it("knows a value that a flow saves in a shell step", async () => {
  const cwd = await shop({
    "flows/seed.flow.yaml": flow("  - shell: { run: x, saveAs: id }\n"),
    "tests/a.probe.yaml": testFile("  - use: seed\n  - goto: /${id}\n"),
  });
  const { tests } = await prepareRun({ cwd });
  expect(tests[0]?.steps[1]).toEqual({ goto: "/${id}" });
});

it("stops before the run when a value is missing or not accepted", async () => {
  expect(
    await problems({
      "flows/login.flow.yaml": login,
      "tests/a.probe.yaml": testFile(
        "  - use: login\n    with: { emial: x }\n",
      ),
    }),
  ).toEqual([
    'tests/a.probe.yaml:4:13 reusable steps "login" ไม่รับค่า "emial" หมายถึง "email" ใช่ไหม',
    'tests/a.probe.yaml:3:10 reusable steps "login" ต้องได้ค่า "password" ให้ใส่ใน with',
  ]);
});

it("names the flows there are when one is not found", async () => {
  const [found] = await problems({
    "flows/login.flow.yaml": login,
    "tests/a.probe.yaml": testFile("  - use: logn\n"),
  });
  expect(found).toBe(
    'tests/a.probe.yaml:3:10 ไม่มี reusable steps "logn" ใน flows/ หมายถึง "login" ใช่ไหม ที่มีคือ login',
  );
  const [none] = await problems({
    "tests/a.probe.yaml": testFile("  - use: login\n"),
  });
  expect(none).toContain("ที่มีคือ ยังไม่มี");
});

it("shows the route of flows that use each other", async () => {
  expect(
    await problems({
      "flows/start.flow.yaml": flow("  - use: a\n"),
      "flows/a.flow.yaml": flow("  - goto: /\n  - use: b\n"),
      "flows/b.flow.yaml": flow("  - use: a\n"),
      "tests/t.probe.yaml": testFile("  - use: start\n"),
    }),
  ).toEqual([
    "flows/b.flow.yaml:3:10 reusable steps เรียกวนกลับ: a → b → a (เรียกจาก tests/t.probe.yaml:3:5)",
  ]);
  const [itself] = await problems({
    "flows/a.flow.yaml": flow("  - use: a\n"),
    "tests/t.probe.yaml": testFile("  - use: a\n"),
  });
  expect(itself).toContain("เรียกวนกลับ: a → a");
});

it("reports a mistake in a flow once, with every test that uses it", async () => {
  const use = testFile("  - use: bad\n  - use: bad\n");
  expect(
    await problems({
      "flows/bad.flow.yaml": flow("  - clik: { text: a }\n"),
      "flows/unused.flow.yaml": "steps: [",
      "tests/a.probe.yaml": use,
      "tests/b.probe.yaml": use,
    }),
  ).toEqual([
    'flows/bad.flow.yaml:3:5 step "clik" ไม่รู้จัก หมายถึง "click" ใช่ไหม (เรียกจาก tests/a.probe.yaml:3:5, tests/a.probe.yaml:4:5, tests/b.probe.yaml:3:5, tests/b.probe.yaml:4:5)',
  ]);
});

it("points at a goto in a flow that needs a target", async () => {
  const cwd = await project({
    "flows/a.flow.yaml": flow("  - goto: /x\n"),
    "tests/a.probe.yaml": testFile("  - use: a\n"),
  });
  const [found] = await failure(() => prepareRun({ cwd }));
  expect(found).toMatchObject({
    file: join(cwd, "flows/a.flow.yaml"),
    line: 3,
    column: 11,
    calledFrom: [{ line: 3, column: 5 }],
  });
});

it("rejects fields that belong to a test file", async () => {
  const text = "name: x\ntags: [a]\nsteps:\n  - goto: /\n";
  const [found] = await failure(() => parseFlow("a.flow.yaml", text));
  expect(found).toMatchObject({ file: "a.flow.yaml", line: 2, column: 1 });
});

it("finds the tests and flows that use a flow", async () => {
  const cwd = await shop({
    "flows/login.flow.yaml": login,
    "flows/setup.flow.yaml": flow("  - use: login\n"),
    "flows/loop.flow.yaml": flow("  - use: loop\n"),
    "flows/broken.flow.yaml": "steps: [",
    "flows/unused.flow.yaml": flow("  - goto: /\n"),
    "tests/a.probe.yaml": testFile("  - use: login\n  - use: login\n"),
    "tests/b.probe.yaml": testFile("  - use: setup\n"),
    "more/c.probe.yaml": testFile("  - use: loop\n  - goto: /\n"),
    "tests/d.probe.yaml": "name: d\n",
  });
  const { flows, unreadable } = await findFlowUsage(cwd);
  const path = (file: string) => join(cwd, file);
  const of = (name: string) => flows.find(({ flow }) => flow === name);
  expect(of("login")).toEqual({
    flow: "login",
    name: "เข้าสู่ระบบ",
    file: path("flows/login.flow.yaml"),
    tests: [path("tests/a.probe.yaml"), path("tests/b.probe.yaml")],
    calledFrom: [
      { file: path("tests/a.probe.yaml"), line: 3, column: 5 },
      { file: path("tests/a.probe.yaml"), line: 4, column: 5 },
      { file: path("flows/setup.flow.yaml"), line: 3, column: 5 },
    ],
  });
  expect(of("loop")?.tests).toEqual([path("more/c.probe.yaml")]);
  expect(of("unused")).toMatchObject({ tests: [], calledFrom: [] });
  expect(of("broken")).not.toHaveProperty("name");
  expect(unreadable.map(({ file }) => file)).toEqual([
    path("flows/broken.flow.yaml"),
    path("tests/d.probe.yaml"),
  ]);
});
