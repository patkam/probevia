import { execFile } from "node:child_process";
import {
  access,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Results, StepReport, TestReport } from "@probevia/schema";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  deleteRuns,
  exportMedia,
  exportReport,
  harFileName,
  listRuns,
  mediaFilesOf,
  mediaZipName,
  pictureFileName,
  reportZipName,
  videoFileName,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const run = promisify(execFile);
const runId = "0b0a7a6e-7f0b-4a55-9f0c-1f1f5f0a0001";
const assets = "assets/01-search-chromium";
const png = "\x89PNG\r\n".repeat(50);

const picture = (name: string, automatic = true) => ({
  name,
  path: `${assets}/${name}.png`,
  automatic,
});

const step = (
  action: StepReport["step"],
  screenshots: StepReport["screenshots"],
): StepReport => ({
  description: "",
  ...(action ? { step: action } : {}),
  line: 1,
  column: 1,
  status: "passed",
  durationMs: 1,
  screenshots,
});

const searchTest: TestReport = {
  file: "tests/shop/search.probe.yaml",
  name: "ค้นหาสินค้า",
  tags: [],
  browser: "chromium",
  status: "passed",
  startedAt: new Date(2026, 11, 23, 7).toISOString(),
  durationMs: 1,
  steps: [
    step({ goto: "/" }, [picture("01-ก")]),
    step({ press: "Enter" }, []),
    step({ screenshot: "x" }, [picture("03-x", false), picture("03-after")]),
    step(undefined, [picture("04-gone")]),
  ],
  video: { path: `${assets}/video.mp4` },
};

const resultsOf = (extra: Partial<Results> = {}) => {
  const results: Results = {
    version: 2,
    id: runId,
    status: "passed",
    startedAt: searchTest.startedAt,
    durationMs: 1000,
    capture: {
      screenshots: "every-step",
      video: "always",
      network: true,
      storage: false,
    },
    tests: [searchTest],
    ...extra,
  };
  return JSON.stringify(results);
};

const folder = "20261223-070000-aaaaaa";

async function finishedRun() {
  const dir = await project({
    [`results/${folder}/results.json`]: resultsOf(),
    [`results/${folder}/report.html`]: "<html>",
    [`results/${folder}/junit.xml`]: "<xml>",
    [`results/${folder}/${assets}/01-ก.png`]: png,
    [`results/${folder}/${assets}/03-x.png`]: "x",
    [`results/${folder}/${assets}/03-after.png`]: "after",
    [`results/${folder}/${assets}/video.mp4`]: "video",
    [`results/${folder}/${assets}/network.js`]: "js",
  });
  return { dir, resultsDir: join(dir, "results") };
}

async function unpackInNode(zip: string, into: string) {
  const { files } = await JSZip.loadAsync(await readFile(zip), {
    checkCRC32: true,
  });
  for (const file of Object.values(files)) {
    const path = join(into, file.name);
    await mkdir(file.dir ? path : dirname(path), { recursive: true });
    if (!file.dir) await writeFile(path, await file.async("nodebuffer"));
  }
}

async function unpack(zip: string, into: string) {
  await mkdir(into);
  if (process.platform === "win32") await unpackInNode(zip, into);
  else await run("unzip", ["-q", zip, "-d", into]);
  const entries = await readdir(into, { recursive: true });
  return entries.map((name) => name.replaceAll("\\", "/")).sort();
}

const shown = {
  runId,
  test: { file: searchTest.file, name: searchTest.name, browser: "chromium" },
} as const;

describe("file names", () => {
  it("tell the test and the step", () => {
    expect(pictureFileName(searchTest, 4)).toBe("search-run-step-5.png");
    expect(pictureFileName(searchTest, 4, 1)).toBe("search-run-step-5-2.png");
    expect(videoFileName(searchTest, "assets/a.b/video.webm")).toBe(
      "search-run.webm",
    );
    const row = { number: 2, label: "หูฟัง", file: "data/a.csv", line: 3 };
    expect(pictureFileName({ ...searchTest, row }, 4)).toBe(
      "search-run-row-2-step-5.png",
    );
    expect(mediaZipName(searchTest)).toBe("search-run-media.zip");
    expect(harFileName(searchTest)).toBe("search-run-2026-12-23.har");
    expect(mediaFilesOf(searchTest).map(({ name }) => name)).toEqual([
      "01-goto.png",
      "03-screenshot.png",
      "03-screenshot-2.png",
      "04-step.png",
      "video.mp4",
    ]);
  });

  it("are safe on Windows and macOS", () => {
    const odd = { file: 'tests/ค้น: "50%" <a>?|*\\b.probe.ts' };
    expect(videoFileName(odd, "video.mp4")).toBe("ค้น- -50%- -a-----b-run.mp4");
    expect(videoFileName({ file: "tests/con.probe.yaml" }, "a.mp4")).toBe(
      "con-run.mp4",
    );
  });

  it("name a report after its test, or the run when there are several", () => {
    const { startedAt } = searchTest;
    const chrome = { ...searchTest, browser: "chrome" as const };
    expect(reportZipName([searchTest, chrome], startedAt)).toBe(
      "search-run-2026-12-23-report.zip",
    );
    const other = { ...searchTest, file: "tests/a.probe.yaml" };
    expect(reportZipName([searchTest, other], startedAt)).toBe(
      "probevia-run-2026-12-23-report.zip",
    );
    expect(reportZipName([], startedAt)).toBe(
      "probevia-run-2026-12-23-report.zip",
    );
  });
});

it("packs the report with everything it needs", async () => {
  const { dir, resultsDir } = await finishedRun();
  const to = join(dir, "รายงาน.zip");
  await exportReport(resultsDir, runId, to);
  const out = join(dir, "out");
  expect(await unpack(to, out)).toEqual([
    "assets",
    assets,
    `${assets}/01-ก.png`,
    `${assets}/03-after.png`,
    `${assets}/03-x.png`,
    `${assets}/network.js`,
    `${assets}/video.mp4`,
    "report.html",
  ]);
  expect(await readFile(join(out, assets, "01-ก.png"), "utf8")).toBe(png);
  await rm(join(resultsDir, folder, "assets"), { recursive: true });
  await exportReport(resultsDir, runId, join(dir, "small.zip"));
  expect(await unpack(join(dir, "small.zip"), join(dir, "small"))).toEqual([
    "report.html",
  ]);
  await rm(join(resultsDir, folder, "report.html"));
  expect(
    (await failure(() => exportReport(resultsDir, runId, to)))[0]?.message,
  ).toContain("report.html");
});

it("packs the pictures in the order of the steps, then the video", async () => {
  const { dir, resultsDir } = await finishedRun();
  const to = join(dir, "media.zip");
  const progress: string[] = [];
  await exportMedia(resultsDir, shown, { kind: "all" }, to, (done, total) =>
    progress.push(`${done}/${total}`),
  );
  expect(progress).toEqual(["0/4", "1/4", "2/4", "3/4", "4/4"]);
  expect(await unpack(to, join(dir, "out"))).toEqual([
    "01-goto.png",
    "03-screenshot-2.png",
    "03-screenshot.png",
    "video.mp4",
  ]);
  await rm(join(resultsDir, folder, "assets"), { recursive: true });
  expect(
    (
      await failure(() => exportMedia(resultsDir, shown, { kind: "all" }, to))
    )[0]?.message,
  ).toContain("assets");
});

it("saves one picture or the video, and nothing else", async () => {
  const { dir, resultsDir } = await finishedRun();
  const to = join(dir, "saved");
  const save = (media: Parameters<typeof exportMedia>[2], target = to) =>
    exportMedia(resultsDir, shown, media, target);
  await save({ kind: "picture", path: `${assets}/03-x.png` });
  expect(await readFile(to, "utf8")).toBe("x");
  await save({ kind: "video" });
  expect(await readFile(to, "utf8")).toBe("video");
  const original = join(resultsDir, folder, assets, "video.mp4");
  await save({ kind: "video" }, original);
  expect(await readFile(original, "utf8")).toBe("video");
  for (const path of ["results.json", `${assets}/04-gone.png`]) {
    const [error] = await failure(() => save({ kind: "picture", path }));
    expect(error?.message).toContain(path.split("/").at(-1));
  }
  const other = { ...shown, test: { ...shown.test, name: "other" } };
  const row = { ...shown, test: { ...shown.test, row: 1 } };
  await failure(() => exportMedia(resultsDir, row, { kind: "video" }, to));
  await failure(() => exportMedia(resultsDir, other, { kind: "video" }, to));
  await expect(
    save({ kind: "video" }, join(dir, "missing/saved")),
  ).rejects.toThrow();
});

it("leaves nothing behind when the place cannot be written", async () => {
  const { dir, resultsDir } = await finishedRun();
  await mkdir(join(dir, "taken"));
  await writeFile(join(dir, "taken/file"), "");
  await expect(
    exportReport(resultsDir, runId, join(dir, "taken")),
  ).rejects.toThrow();
  await expect(access(join(dir, "taken.part"))).rejects.toThrow();
});

it("deletes the runs before a day with their files", async () => {
  const runAt = (day: number) =>
    resultsOf({
      id: `run-${day}`,
      startedAt: new Date(2026, 11, day).toISOString(),
    });
  const dir = await project({
    "results/20261201-000000-aaaaaa/results.json": runAt(1),
    "results/20261202-000000-aaaaaa/results.json": runAt(2),
    "results/20261203-000000-aaaaaa/results.json": runAt(3),
    "results/notes/mine.txt": "keep",
  });
  const resultsDir = join(dir, "results");
  const to = new Date(2026, 11, 3).toISOString();
  expect(await deleteRuns(resultsDir, { to })).toBe(2);
  const { runs, total } = await listRuns(resultsDir, {}, { limit: 10 });
  expect([runs.map(({ id }) => id), total]).toEqual([["run-3"], 1]);
  expect(await deleteRuns(resultsDir, {})).toBe(1);
  const left = await readdir(resultsDir);
  expect(left.filter((name) => !name.startsWith("history.db"))).toEqual([
    "notes",
  ]);
});
