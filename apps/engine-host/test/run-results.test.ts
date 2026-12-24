import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { engine, folder, shop, writeFiles } from "./helpers.js";

const file = "tests/a.probe.yaml";
const har = "assets/01-a/network.har";

async function finishedRun() {
  const started = await engine();
  const { client, next, server } = started;
  const path = await shop({ [file]: "name: a\nsteps:\n  - goto: /\n" });
  const { runId } = await client.call("run.start", {
    path,
    files: [file],
    language: "th",
  });
  const run = dirname((await next("runFinished")).reportFile);
  await writeFiles(run, {
    "a.png": "0123456789",
    "empty.png": "",
    "secret.txt": "x",
    [har]: "{}",
  });
  const opened = await client.call("run.results", { path, runId });
  const get = (name: string, range?: string, method = "GET") =>
    fetch(`http://127.0.0.1:${server.port}${opened.files}${name}`, {
      method,
      ...(range ? { headers: { range } } : {}),
    });
  return { ...started, path, runId, run, opened, get };
}

it("opens a run and its pictures", async () => {
  const { client, path, runId, run, opened, get } = await finishedRun();
  expect(opened).toMatchObject({
    folder: run,
    reportFile: join(run, "report.html"),
    results: { id: runId, tests: [{ file, status: "passed" }] },
  });
  const again = await client.call("run.results", { path, runId });
  expect(again.files).toBe(opened.files);
  const whole = await get("a.png");
  expect(whole.status).toBe(200);
  expect(whole.headers.get("content-type")).toBe("image/png");
  expect(await whole.text()).toBe("0123456789");
  expect(await (await get("empty.png")).text()).toBe("");
  expect(await (await get(har)).json()).toEqual({});
});

it("sends the part of a video that the player asks for", async () => {
  const { get } = await finishedRun();
  const part = async (range: string) => {
    const response = await get("a.png", range);
    return [
      response.status,
      response.headers.get("content-range"),
      await response.text(),
    ];
  };
  expect(await part("bytes=2-4")).toEqual([206, "bytes 2-4/10", "234"]);
  expect(await part("bytes=7-")).toEqual([206, "bytes 7-9/10", "789"]);
  expect(await part("bytes=-2")).toEqual([206, "bytes 8-9/10", "89"]);
  expect(await part("bytes=0-99")).toEqual([206, "bytes 0-9/10", "0123456789"]);
  expect(await part("bytes=20-")).toEqual([416, "bytes */10", ""]);
  expect(await part("lines=1")).toEqual([200, null, "0123456789"]);
});

it("shares nothing but the pictures, videos and HAR of the run", async () => {
  const { get, run, server, opened } = await finishedRun();
  const outside = await folder({ "outside.png": "x" });
  await mkdir(join(run, "folder.png"));
  await symlink(outside, join(run, "link"), "junction");
  const { port } = server;
  const statuses = await Promise.all([
    get("secret.txt"),
    get("results.json"),
    get("missing.png"),
    get("link/outside.png"),
    get("..%2F..%2Fprobevia.config.yaml"),
    get("%E0%A4%A"),
    get("a.png", undefined, "POST"),
    fetch(`http://127.0.0.1:${port}/files/abc/a.png`),
    fetch(`http://127.0.0.1:${port}/`),
    fetch(`http://127.0.0.1:${port}${opened.files}`),
    get("folder.png"),
  ]);
  expect(statuses.map(({ status }) => status)).toEqual(Array(11).fill(404));
});

it("saves the HAR of a test where the user wants it", async () => {
  const { client, path, runId, run } = await finishedRun();
  const resultsFile = join(run, "results.json");
  const results = JSON.parse(await readFile(resultsFile, "utf8"));
  results.tests[0].network = {
    har,
    script: "network.js",
    requests: 1,
    failed: 0,
    bytes: 1,
  };
  await writeFile(resultsFile, JSON.stringify(results));
  const to = join(path, "saved.har");
  await client.call("run.saveHar", { path, runId, har, to });
  expect(await readFile(to, "utf8")).toBe("{}");
  await client.call("run.saveHar", { path, runId, har, to: join(run, har) });
  await expect(
    client.call("run.saveHar", { path, runId, har: "results.json", to }),
  ).rejects.toMatchObject({
    problems: [{ message: { text: expect.any(String) } }],
  });
});

it("lists the last runs of a test", async () => {
  const { client, path, runId } = await finishedRun();
  const history = await client.call("test.history", {
    path,
    file,
    name: "a",
    browser: "chromium",
    limit: 8,
  });
  expect(history).toMatchObject([{ runId, status: "passed", stopped: false }]);
  await expect(
    client.call("run.results", { path, runId: "20260101-000000-aaaaaa" }),
  ).rejects.toThrow();
});

it("exports the report and the pictures, and tells how far it is", async () => {
  const { client, next, path, runId, run } = await finishedRun();
  const resultsFile = join(run, "results.json");
  const results = JSON.parse(await readFile(resultsFile, "utf8"));
  results.tests[0].steps[0].screenshots = [
    { name: "a", path: "a.png", automatic: true },
  ];
  await writeFile(resultsFile, JSON.stringify(results));
  const report = join(path, "report.zip");
  await client.call("run.export", { path, runId, to: report });
  expect((await readFile(report)).subarray(0, 2).toString()).toBe("PK");
  expect(await next("exportProgress")).toMatchObject({ to: report, done: 0 });
  const test = { file, name: "a", browser: results.tests[0].browser };
  const to = join(path, "saved.png");
  const media = { kind: "picture", path: "a.png" } as const;
  await client.call("media.export", { path, runId, test, media, to });
  expect(await readFile(to, "utf8")).toBe("0123456789");
});

it("deletes old runs", async () => {
  const { client, path, runId } = await finishedRun();
  const before = "2020-01-01T00:00:00.000Z";
  expect(await client.call("runs.delete", { path, before })).toEqual({
    deleted: 0,
  });
  const page = await client.call("project.runs", { path, limit: 1, offset: 0 });
  expect(page).toMatchObject({ total: 1, runs: [{ id: runId }] });
  expect(await client.call("runs.delete", { path })).toEqual({ deleted: 1 });
  expect((await client.call("project.runs", { path, limit: 1 })).total).toBe(0);
});
