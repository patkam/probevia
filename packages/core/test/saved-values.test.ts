import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Step } from "@probevia/schema";
import { expect, it } from "vitest";
import { type Driver, prepareRun, run } from "../src/index.js";
import { failure, project } from "./helpers.js";

const config =
  "version: 1\nname: s\ntargets: { web: { baseUrl: https://a.example } }\n";
const yaml = (steps: string, rest = "") => `name: a\n${rest}steps:\n${steps}`;

async function runWith(
  files: Record<string, string>,
  { failOn = "", retries = 0 } = {},
) {
  const cwd = await project({ "probevia.config.yaml": config, ...files });
  const seen: Step[] = [];
  let failures = 0;
  const driver: Driver = {
    open: async () => ({
      execute: async (step, context) => {
        seen.push(step);
        if ("download" in step) {
          await context.saveDownload(step.download, (file) =>
            writeFile(file, `content of ${step.download}`),
          );
        }
        if ("goto" in step && step.goto === failOn) {
          failures += 1;
          throw new Error(`no ${failures}`);
        }
      },
      screenshot: async () => Buffer.from("png"),
      close: async () => {},
    }),
  };
  const prepared = await prepareRun({
    cwd,
    overrides: { timeout: "200ms", retries },
  });
  const result = await run(prepared, driver);
  return { cwd, seen, result, prepared };
}

const gotos = (steps: readonly Step[]) =>
  steps.flatMap((step) => ("goto" in step ? [step.goto] : []));

it("checks the file that was just downloaded, and keeps it in the run folder", async () => {
  const { result } = await runWith({
    "tests/a.probe.yaml": yaml(
      '  - download: a/b.csv\n  - file: { path: "${lastDownload}", expect: { contains: a/b } }\n  - download: c.csv\n  - file: { path: "${lastDownload}", expect: { contains: c.csv } }\n',
    ),
  });
  const [test] = result.tests;
  expect(test?.error).toBeUndefined();
  const path = "assets/downloads/01-a-chromium/01-a-b.csv";
  expect(test?.steps[0]?.downloads).toEqual([
    { name: "a/b.csv", path, size: 18 },
  ]);
  expect(await readFile(join(result.dir, path), "utf8")).toBe(
    "content of a/b.csv",
  );
  expect(test?.steps[1]).not.toHaveProperty("downloads");
});

it("fills in a value saved while running, everywhere it is used", async () => {
  const { seen, result } = await runWith({
    "flows/open.flow.yaml":
      'name: x\nparams: { file: null, copy: "${lastDownload}", plain: p }\nsteps:\n  - goto: "/${file}"\n  - goto: "/copy/${copy}/${plain}"\n  - goto: "/own/${lastDownload}"\n',
    "tests/a.probe.yaml": yaml(
      '  - goto: "/$${lastDownload}/${lastDownload}"\n  - download: a.csv\n  - goto: "/$${lastDownload}/${lastDownload}"\n  - use: open\n    with: { file: "${lastDownload}" }\n    timeout: 90ms\n',
      "variables: { lastDownload: before }\n",
    ),
  });
  expect(result.tests[0]?.error).toBeUndefined();
  const file = join(result.dir, "assets/downloads/01-a-chromium/02-a.csv");
  expect(gotos(seen)).toEqual([
    "/${lastDownload}/before",
    `/\${lastDownload}/${file}`,
    `/${file}`,
    `/copy/${file}/p`,
    `/own/${file}`,
  ]);
  expect(result.tests[0]?.steps.at(-1)?.step).toMatchObject({
    goto: `/own/${file}`,
    timeout: "90ms",
  });
});

it("lets a param of a flow win over a saved value of the same name", async () => {
  const { seen } = await runWith({
    "flows/open.flow.yaml":
      'name: x\nparams: { lastDownload: mine }\nsteps:\n  - goto: "/${lastDownload}"\n',
    "tests/a.probe.yaml": yaml("  - download: a.csv\n  - use: open\n"),
  });
  expect(gotos(seen)).toEqual(["/mine"]);
});

it("explains a value that was never saved, because an earlier step failed", async () => {
  const { result } = await runWith(
    {
      "tests/a.probe.yaml": `${yaml("  - goto: /bad\n  - download: a.csv\n")}afterEach:\n  - goto: "/\${lastDownload}/\${lastDownload}"\n`,
    },
    { failOn: "/bad" },
  );
  expect(result.tests[0]?.steps.map(({ error }) => error)).toEqual([
    "no 1",
    undefined,
    'variable "lastDownload" ยังไม่มีค่า เพราะ step ที่เก็บค่านี้ไม่ได้ run',
  ]);
});

it("still stops before the run when nothing saves the value first", async () => {
  const cwd = await project({
    "probevia.config.yaml": config,
    "tests/a.probe.yaml": yaml(
      '  - goto: "/${lastDownload}"\n  - download: a.csv\n',
    ),
  });
  expect(await failure(() => prepareRun({ cwd }))).toMatchObject([
    { message: 'variable "lastDownload" ไม่มีค่า', line: 3 },
  ]);
});

it("gives a TypeScript test the saved value in p.variables", async () => {
  const { seen, result } = await runWith({
    "tests/a.probe.ts":
      'import { test } from "@probevia/test";\ntest("a", async (p) => {\n  await p.goto(`/${p.variables.lastDownload}`);\n  await p.download("a.csv");\n  await p.goto(`/${p.variables.lastDownload}`);\n  await p.file({ path: p.variables.lastDownload ?? "", expect: { sizeMin: 1 } });\n});\n',
  });
  expect(result.tests[0]?.error).toBeUndefined();
  expect(gotos(seen)).toEqual([
    "/undefined",
    expect.stringMatching(/01-a-chromium[\\/]02-a\.csv$/),
  ]);
});

it("keeps only the files of the last attempt", async () => {
  const { result } = await runWith(
    { "tests/a.probe.yaml": yaml("  - download: a.csv\n  - goto: /bad\n") },
    { failOn: "/bad", retries: 1 },
  );
  expect(result.tests[0]?.attempts).toHaveLength(2);
  expect(
    await readdir(join(result.dir, "assets/downloads/01-a-chromium")),
  ).toEqual(["01-a.csv"]);
});

it("logs in every time when the login uses a value of the run", async () => {
  const { prepared } = await runWith({
    "flows/login.flow.yaml":
      "name: x\nkeepSession: true\nsteps:\n  - goto: https://a.example\n  - download: a.csv\n",
    "tests/a.probe.yaml": yaml("  - use: login\n"),
  });
  expect(prepared.tests[0]).not.toHaveProperty("keptSession");
});

it("fills in what a command printed, and hides it when it looks secret", async () => {
  const { seen, result, prepared } = await runWith(
    {
      "print.mjs": 'console.log("s3cret-value");\n',
      "tests/a.probe.yaml": yaml(
        '  - shell: { run: "node print.mjs", saveAs: api_token }\n    timeout: 15s\n  - goto: "/${api_token}"\n  - goto: /bad\n',
      ),
    },
    { failOn: "/bad" },
  );
  expect(gotos(seen)).toEqual(["/s3cret-value", "/bad"]);
  expect(result.tests[0]?.steps[0]?.output).toEqual({
    exitCode: 0,
    stdout: "s3cret-value\n",
    stderr: "",
  });
  expect(prepared.project.secrets.mask("s3cret-value")).toBe("••••");
}, 20_000);
