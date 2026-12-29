import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Driver, prepareRun, run, StepError } from "@probevia/core";
import { resultsSchema } from "@probevia/schema";
import { type Browser, chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startMockvia } from "../../core/test/fake-mockvia.js";
import { type ReportFiles, toResults, writeReports } from "../src/index.js";

const secret = "pa55<word>&";
let cwd: string;
let files: ReportFiles;
let browser: Browser;

const driver: Driver = {
  open: async () => ({
    execute: async (step) => {
      if ("press" in step) {
        throw new StepError(`${secret} </script> rejected`, {
          kind: "text",
          expected: `${secret}${"x".repeat(600)}`,
        });
      }
    },
    screenshot: async () => {
      const page = await browser.newPage();
      const png = await page.screenshot();
      await page.close();
      return png;
    },
    close: async () => {},
  }),
};

beforeAll(async () => {
  browser = await chromium.launch();
  cwd = await mkdtemp(join(tmpdir(), "probevia-report-"));
  await mkdir(join(cwd, "tests"));
  await writeFile(join(cwd, ".env"), `QA_PASSWORD='${secret}'\n`);
  await writeFile(
    join(cwd, "probevia.config.yaml"),
    "version: 1\nname: ร้าน\nenvironments:\n  dev: {}\n",
  );
  await writeFile(
    join(cwd, "tests/50% off #1.probe.yaml"),
    'name: $& ล็อกอิน\nsteps:\n  - type: { into: { css: "#p" }, text: "${env.QA_PASSWORD}" }\n  - storage: { type: cookie, key: access_token, value: abc, set: true }\n  - storage: { type: cookie, clear: true }\n  - use: send\n',
  );
  await mkdir(join(cwd, "flows"));
  await writeFile(
    join(cwd, "flows/send.flow.yaml"),
    `name: ส่ง ${secret}\nsteps:\n  - press: Enter\n`,
  );
  const prepared = await prepareRun({ cwd });
  const result = await run(prepared, driver);
  files = await writeReports(prepared, result, {
    cwd,
    junitPath: "ci/results/junit.xml",
  });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  await rm(cwd, { recursive: true, force: true });
});

it("writes results.json that follows its schema", async () => {
  const parsed = resultsSchema.parse(
    JSON.parse(await readFile(files.json, "utf8")),
  );
  expect(parsed).toMatchObject({
    project: "ร้าน",
    environment: "dev",
    status: "failed",
    tests: [{ file: "tests/50% off #1.probe.yaml", browser: "chromium" }],
  });
});

it("tells where a step of a flow is, and where it was used", async () => {
  const { tests } = resultsSchema.parse(
    JSON.parse(await readFile(files.json, "utf8")),
  );
  const [own, , , inFlow] = tests[0]?.steps ?? [];
  expect(own).not.toHaveProperty("calls");
  expect(inFlow).toMatchObject({
    file: "flows/send.flow.yaml",
    line: 3,
    calls: [
      {
        flow: "send",
        name: "ส่ง ••••",
        file: "tests/50% off #1.probe.yaml",
        line: 6,
        column: 5,
      },
    ],
  });
});

it("keeps the step and the kind of its problem, without secrets", async () => {
  const { tests } = resultsSchema.parse(
    JSON.parse(await readFile(files.json, "utf8")),
  );
  const [type, token, clear, press] = tests[0]?.steps ?? [];
  expect(type?.step).toEqual({ type: { into: { css: "#p" }, text: "••••" } });
  expect(token?.step).toMatchObject({
    storage: { type: "cookie", key: "access_token", value: "••••", set: true },
  });
  expect(clear?.step).toEqual({ storage: { type: "cookie", clear: true } });
  expect(press?.step).toEqual({ press: "Enter" });
  expect(press?.problem?.kind).toBe("text");
  expect(press?.problem?.expected).toMatch(/^••••x{496}…$/);
  expect(type).not.toHaveProperty("problem");
});

it("never writes a secret", async () => {
  const copy = join(cwd, "ci/results/junit.xml");
  expect(await readFile(copy, "utf8")).toContain(
    'file="tests/50% off #1.probe.yaml"',
  );
  for (const file of [...Object.values(files), copy]) {
    const text = await readFile(file, "utf8");
    expect(text).toContain("••••");
    expect(text).not.toContain("pa55");
  }
});

it("keeps the end of a long command output, without secrets", async () => {
  const prepared = await prepareRun({ cwd });
  const [tested] = (await run(prepared, driver)).tests;
  const [first] = tested?.steps ?? [];
  if (!tested || !first) throw new Error("expected a step");
  const output = {
    exitCode: 1,
    stdout: `${"x".repeat(30_000)} ${secret} end`,
    stderr: "short",
  };
  const report = toResults(prepared, {
    id: "a",
    dir: cwd,
    startedAt: new Date(),
    durationMs: 1,
    status: "failed",
    tests: [{ ...tested, steps: [{ ...first, output }] }],
  });
  const shown = resultsSchema.parse(report).tests[0]?.steps[0]?.output;
  expect(shown?.stdout).toMatch(/^…x+ •••• end$/);
  expect(shown?.stdout).toHaveLength(20_001);
  expect(shown).toMatchObject({ exitCode: 1, stderr: "short" });
});

it("keeps a copy of each picture that an offline report can save", async () => {
  const { tests } = resultsSchema.parse(
    JSON.parse(await readFile(files.json, "utf8")),
  );
  const [shot] = tests[0]?.steps.at(-1)?.screenshots ?? [];
  const picture = join(files.html, "..", shot?.path ?? "");
  const script = await readFile(`${picture}.js`, "utf8");
  const base64 = (await readFile(picture)).toString("base64");
  expect(script).toBe(`globalThis.__probeviaMedia("${base64}");\n`);
});

describe("report.html in a browser", () => {
  it("opens from a file, loads nothing from the network and can move", async () => {
    const moved = join(cwd, "moved here");
    await rename(join(files.html, ".."), moved);
    const page = await browser.newPage();
    const requests: string[] = [];
    const errors: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(pathToFileURL(join(moved, "report.html")).href);
    await page.getByRole("heading", { name: "$& ล็อกอิน" }).waitFor();
    await page.getByText("•••• </script> rejected").waitFor();
    const image = page.getByRole("img", { name: "ภาพตอนพัง" });
    await expect
      .poll(() =>
        image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
      )
      .toBe(1280);
    expect(errors).toEqual([]);
    expect(requests.filter((url) => !url.startsWith("file:"))).toEqual([]);
    await access(join(moved, "junit.xml"));
    await page.close();
  });
});

it("keeps how the mocks were used, without secrets", async () => {
  const mockvia = await startMockvia();
  const folder = await mkdtemp(join(tmpdir(), "probevia-report-"));
  await mkdir(join(folder, "tests"));
  await writeFile(join(folder, ".env"), "QA_KEY=k3y-value\n");
  await writeFile(
    join(folder, "probevia.config.yaml"),
    `version: 1\nname: x\nmockvia: { url: "${mockvia.url}", intercept: ["**"] }\n`,
  );
  await writeFile(
    join(folder, "tests/a.probe.yaml"),
    "name: a\nsteps:\n  - goto: https://shop.example.com\n",
  );
  const prepared = await prepareRun({ cwd: folder });
  const result = await run(prepared, {
    open: async ({ intercept }) => ({
      execute: async () => {
        for (const path of ["login?key=k3y-value", "other"]) {
          const url = `https://api.example.com/${path}`;
          await intercept?.handle({ method: "POST", url, headers: {} });
        }
      },
      screenshot: async () => new Uint8Array(),
      close: async () => {},
    }),
  });
  const parsed = resultsSchema.parse(
    JSON.parse(JSON.stringify(toResults(prepared, result))),
  );
  expect(parsed.mockvia?.coverage).toMatchObject({ used: 1, total: 3 });
  expect(parsed.tests[0]?.mockvia?.requests).toMatchObject([
    { url: "https://api.example.com/login?key=••••", mock: "post-login" },
    { url: "https://api.example.com/other", by: "none" },
  ]);
  await mockvia.close();
  await rm(folder, { recursive: true, force: true });
});
