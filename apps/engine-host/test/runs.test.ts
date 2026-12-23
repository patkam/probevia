import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { engine, fakeDriver, folder, shop } from "./helpers.js";

const login = `name: login
beforeEach:
  - goto: /
steps:
  - type: { into: { label: Password }, text: "\${env.QA_PASSWORD}" }
  - click: { text: Save }
afterEach:
  - goto: /out
`;

it("sends each step as it ends, without any secret", async () => {
  const { client, events, next } = await engine({
    driver: fakeDriver(async (step) => {
      if ("click" in step) throw new Error("ไม่พบไฟล์ very-secret");
    }),
  });
  const path = await shop({
    "tests/login.probe.yaml": login,
    ".env": "QA_PASSWORD=very-secret",
  });
  const { runId } = await client.call("run.start", {
    path,
    files: ["tests/login.probe.yaml"],
    environment: "staging",
    language: "en",
  });
  const finished = await next("runFinished");
  expect(finished).toMatchObject({ runId, status: "failed" });
  const types = events.map(({ type }) => type);
  expect(types.filter((type) => type !== "runPreview")).toEqual([
    "runStarted",
    "testStarted",
    ...Array(4).fill("stepFinished"),
    "testFinished",
    "runFinished",
  ]);
  expect(events[0]).toMatchObject({
    environment: "staging",
    tests: [
      {
        file: "tests/login.probe.yaml",
        name: "login",
        browser: "chromium",
        steps: [
          { phase: "beforeEach" },
          { phase: "steps" },
          { phase: "steps" },
          { phase: "afterEach" },
        ],
      },
    ],
  });
  const [, , third] = events.filter(({ type }) => type === "stepFinished");
  expect(third).toMatchObject({
    test: 0,
    result: {
      status: "failed",
      error: { key: "ไม่พบไฟล์ {0}", params: ["••••"] },
    },
  });
  expect(JSON.stringify(events)).not.toContain("very-secret");
  const report = await readFile(finished.reportFile, "utf8");
  expect(report).toContain('<html lang="en">');
  const { runs } = await client.call("project.runs", { path, limit: 5 });
  expect(runs).toMatchObject([
    { id: runId, status: "failed", environment: "staging", failed: 1 },
  ]);
  const { tests } = await client.call("tests.list", { path });
  expect(tests[0]?.lastResult?.status).toBe("failed");
  const { lastRun } = await client.call("project.summary", { path });
  expect(lastRun?.id).toBe(runId);
  await access(join(dirname(finished.reportFile), "junit.xml"));
});

it("tells about another try and warnings", async () => {
  let tries = 0;
  const { client, events, next } = await engine({
    driver: fakeDriver(async () => {
      tries += 1;
      if (tries === 1) throw new Error("once");
    }),
  });
  const path = await folder({
    "probevia.config.yaml":
      "version: 1\nname: x\nsettings: { retries: 1, network: false }\n",
    "tests/a.probe.yaml": "name: a\nsteps:\n  - goto: https://example.com\n",
  });
  await client.call("run.start", { path, language: "th" });
  await next("runFinished");
  expect(events.find(({ type }) => type === "testRestarted")).toMatchObject({
    test: 0,
    attempt: 2,
  });
  expect(events.find(({ type }) => type === "testFinished")).toMatchObject({
    status: "passed",
    flaky: true,
  });
});

it("runs one at a time, and says why it cannot start", async () => {
  const gate = Promise.withResolvers<void>();
  const { client, next } = await engine({
    driver: fakeDriver(() => gate.promise),
  });
  const path = await shop({
    "tests/broken/a.probe.yaml": "name: a\nsteps:\n  - clik: x\n",
  });
  const start = (file: string) =>
    client.call("run.start", { path, files: [file], language: "th" });
  await expect(start("tests/broken")).rejects.toMatchObject({
    reason: "problems",
    problems: [{ line: 3 }],
  });
  await expect(start("tests/none*")).rejects.toMatchObject({
    reason: "noTests",
  });
  await start("tests/smoke.probe.yaml");
  await expect(start("tests/smoke.probe.yaml")).rejects.toMatchObject({
    reason: "busy",
  });
  gate.resolve();
  await next("runFinished");
  await start("tests/smoke.probe.yaml");
});

it("tells when results cannot be written", async () => {
  const { client, next } = await engine();
  const path = await folder({
    "probevia.config.yaml":
      "version: 1\nname: x\nsettings: { resultsDir: taken }\n",
    taken: "a file",
    "tests/a.probe.yaml": "name: a\nsteps:\n  - goto: https://example.com\n",
  });
  const start = () => client.call("run.start", { path, language: "th" });
  await expect(start()).rejects.toMatchObject({ reason: "internal" });
  await expect(start()).rejects.toMatchObject({ reason: "internal" });
  expect(next).toBeDefined();
});

it("stops a run, keeps its results and can run again", async () => {
  let slow = true;
  const { client, events, next } = await engine({
    driver: {
      open: async () => ({
        execute: (step) =>
          slow && "wait" in step ? new Promise(() => {}) : Promise.resolve(),
        screenshot: async () => Buffer.from("picture"),
        close: async () => {},
      }),
    },
  });
  const path = await shop({
    "tests/slow.probe.yaml": "name: a\nsteps:\n  - goto: /\n  - wait: 5m\n",
  });
  const start = () =>
    client.call("run.start", {
      path,
      files: ["tests/slow.probe.yaml"],
      language: "th",
    });
  const { runId } = await start();
  const { png } = await next("runPreview");
  expect(Buffer.from(png, "base64").toString()).toBe("picture");
  await client.call("run.stop", { runId: "another" });
  await client.call("run.stop", { runId });
  expect(await next("runFinished")).toMatchObject({
    status: "failed",
    stopped: true,
  });
  expect(await next("testFinished")).toMatchObject({ stopped: true });
  const steps = events.filter(({ type }) => type === "stepFinished");
  expect(steps).toMatchObject([
    { result: { status: "passed" } },
    { result: { status: "skipped" } },
  ]);
  const {
    runs: [run],
  } = await client.call("project.runs", { path, limit: 1 });
  expect(run).toMatchObject({ id: runId, stopped: true });
  const { tests } = await client.call("tests.list", { path });
  const stopped = tests.find(({ name }) => name === "a");
  expect(stopped).not.toHaveProperty("lastResult");
  slow = false;
  await start();
});
