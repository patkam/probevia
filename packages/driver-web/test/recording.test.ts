import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  defaultSettings,
  findFfmpeg,
  type RecordingOptions,
  type SessionOptions,
} from "@probevia/core";
import type { Har, Step } from "@probevia/schema";
import { chromium, firefox, type Page, webkit } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { webDriver } from "../src/index.js";
import { testedBrowser } from "./tested-browser.js";

const browserType = { chromium, firefox, webkit }[testedBrowser];

let server: Server;
let baseUrl: string;
let dir: string;

const page = `<body style="background:#f00"><button onclick="paint()">ก</button><script>
localStorage.setItem("opened", "yes");
function paint() {
  document.body.style.background = "#00f";
  sessionStorage.setItem("color", "blue");
  document.cookie = "color=blue";
  fetch("/save", { method: "POST", body: "สี" });
}
</script>`;

beforeAll(async () => {
  server = createServer((request, response) => {
    const headers = {
      "content-type": "text/html; charset=utf-8",
      "set-cookie": "sid=a8f3; HttpOnly",
    };
    response.writeHead(request.url === "/save" ? 500 : 200, headers).end(page);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  dir = await mkdtemp(join(tmpdir(), "probevia-recording-"));
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  server?.closeAllConnections();
  server?.close();
  await rm(dir, { recursive: true, force: true });
});

async function open(recording: Partial<RecordingOptions> = {}) {
  const options: SessionOptions = {
    testFile: join(dir, "a.probe.yaml"),
    browser: testedBrowser,
    baseUrl,
    recording: {
      dir: await mkdtemp(join(dir, "session-")),
      video: false,
      network: false,
      ...recording,
    },
    config: {
      root: dir,
      targets: {},
      variables: {},
      mcpEnabled: true,
      allowlist: [],
      pools: {},
      settings: defaultSettings,
    },
  };
  const session = await webDriver.open(options);
  const step = (value: Step) =>
    session.execute(value, {
      timeoutMs: 5000,
      signal: AbortSignal.timeout(5000),
      usedFallback: () => {},
      attachScreenshot: async () => {},
      saveDownload: async () => {},
    });
  return { session, step };
}

async function pixelAt(file: string, seconds: number): Promise<number[]> {
  const [ffmpeg = ""] = await findFfmpeg();
  const { stdout } = await promisify(execFile)(
    ffmpeg,
    [
      ...["-loglevel", "error", "-ss", seconds.toFixed(3), "-i", file],
      ...["-frames:v", "1", "-vf", "crop=8:8:600:600,scale=1:1"],
      ...["-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
    ],
    { encoding: "buffer" },
  );
  return [...stdout];
}

it("finds the ffmpeg that comes with the built package", async () => {
  const [bundled, ...others] = await findFfmpeg();
  expect(bundled).toMatch(/node_modules.ffmpeg-static.ffmpeg(\.exe)?$/);
  expect(others).toEqual(["ffmpeg"]);
});

it("films the test, with times that match the clock within half a second", async () => {
  const { session, step } = await open({ video: true });
  await step({ goto: "/" });
  await step({ wait: "1500ms" });
  const clickedAt = Date.now();
  await step({ click: { role: "button", name: "ก" } });
  await step({ wait: "1500ms" });
  const { video, videoError } = (await session.stopRecording?.()) ?? {};
  await session.close();
  expect(videoError).toBeUndefined();
  if (!video) throw new Error("expected a video");
  const clicked = (clickedAt - video.startedAt) / 1000;
  const [redBefore = 0, , blueBefore = 0] = await pixelAt(
    video.file,
    clicked - 0.5,
  );
  expect(redBefore).toBeGreaterThan(200);
  expect(blueBefore).toBeLessThan(60);
  const [redAfter = 0, , blueAfter = 0] = await pixelAt(
    video.file,
    clicked + 0.5,
  );
  expect(redAfter).toBeLessThan(60);
  expect(blueAfter).toBeGreaterThan(200);
}, 30_000);

async function videoStartWith(start: Page["screencast"]["start"]) {
  const browser = await browserType.launch();
  const newContext = browser.newContext.bind(browser);
  vi.spyOn(browser, "newContext").mockImplementation(async (options) => {
    const context = await newContext(options);
    const newPage = context.newPage.bind(context);
    vi.spyOn(context, "newPage").mockImplementation(async () => {
      const page = await newPage();
      vi.spyOn(page.screencast, "start").mockImplementation(start);
      return page;
    });
    return context;
  });
  vi.spyOn(browserType, "launch").mockResolvedValue(browser);
  const before = Date.now();
  const { session, step } = await open({ video: true });
  const after = Date.now();
  await step({ goto: "/" });
  const { video } = (await session.stopRecording?.()) ?? {};
  await session.close();
  return { before, after, startedAt: video?.startedAt };
}

it("counts video time from the first frame, however late it comes", async () => {
  const late = Date.now() + 60_000;
  const { startedAt } = await videoStartWith(async (options) => {
    for (const timestamp of [late, late + 40]) {
      options?.onFrame?.({
        data: Buffer.alloc(0),
        timestamp,
        viewportWidth: 1280,
        viewportHeight: 720,
      });
    }
    return { dispose: async () => {}, [Symbol.asyncDispose]: async () => {} };
  });
  expect(startedAt).toBe(late);
}, 30_000);

it("films from before the first step, even when nothing on the page changes", async () => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { session, step } = await open({ video: true });
    const readyAt = Date.now();
    await step({ wait: "300ms" });
    const { video } = (await session.stopRecording?.()) ?? {};
    await session.close();
    expect(video?.startedAt).toBeLessThanOrEqual(readyAt);
    expect(readyAt - (video?.startedAt ?? 0)).toBeLessThan(1000);
  }
}, 60_000);

it("counts video time from the opening of the page when frames cannot be watched", async () => {
  const { before, after, startedAt } = await videoStartWith(async () => {
    throw new Error("Screencast is already started");
  });
  expect(startedAt).toBeGreaterThanOrEqual(before);
  expect(startedAt).toBeLessThanOrEqual(after);
}, 30_000);

it("records requests with their bodies in a HAR", async () => {
  const { session, step } = await open({ network: true });
  await step({ goto: "/" });
  await step({ click: { role: "button", name: "ก" } });
  await step({ wait: "200ms" });
  const recording = await session.stopRecording?.();
  await session.close();
  expect(recording?.video).toBeUndefined();
  const { log }: Har = JSON.parse(await readFile(recording?.har ?? "", "utf8"));
  const saved = log.entries.find(({ request }) => request.method === "POST");
  expect(saved).toMatchObject({
    request: { url: `${baseUrl}/save`, postData: { text: "สี" } },
    response: { status: 500, content: { text: page } },
  });
}, 30_000);

it("goes on without a video when filming cannot start", async () => {
  const browser = await browserType.launch();
  const newContext = browser.newContext.bind(browser);
  vi.spyOn(browser, "newContext").mockImplementation(async (options) => {
    const context = await newContext({ ...options, recordVideo: undefined });
    if (options?.recordVideo) {
      vi.spyOn(context, "newPage").mockRejectedValue(
        new Error("browserContext.newPage: Executable doesn't exist at ffmpeg"),
      );
    }
    return context;
  });
  vi.spyOn(browserType, "launch").mockResolvedValue(browser);
  const { session, step } = await open({ video: true });
  await step({ goto: "/" });
  expect(await session.stopRecording?.()).toEqual({
    videoError: "Executable doesn't exist at ffmpeg",
  });
  await session.close();
}, 30_000);

it("says why nothing was recorded when the page cannot close", async () => {
  const browser = await browserType.launch();
  const newContext = browser.newContext.bind(browser);
  vi.spyOn(browser, "newContext").mockImplementation(async (options) => {
    const context = await newContext(options);
    vi.spyOn(context as { close(): Promise<void> }, "close").mockRejectedValue(
      new Error("browserContext.close: stuck"),
    );
    return context;
  });
  vi.spyOn(browserType, "launch").mockResolvedValue(browser);
  const both = await open({ video: true, network: true });
  expect(await both.session.stopRecording?.()).toEqual({
    videoError: "stuck",
    networkError: "stuck",
  });
  await both.session.close();
}, 30_000);

it("reads the storage of the open site, and before it opens", async () => {
  const { session, step } = await open();
  expect(await session.readStorage?.()).toEqual({
    origin: baseUrl,
    localStorage: {},
    cookies: [],
  });
  await step({
    storage: { type: "localStorage", key: "early", value: "1", set: true },
  });
  expect(await session.readStorage?.()).toMatchObject({
    localStorage: { early: "1" },
  });
  await step({ goto: "/" });
  await step({ click: { role: "button", name: "ก" } });
  const cookie = { domain: "127.0.0.1", path: "/" };
  expect(await session.readStorage?.()).toEqual({
    origin: baseUrl,
    localStorage: { early: "1", opened: "yes" },
    sessionStorage: { color: "blue" },
    cookies: expect.arrayContaining([
      { ...cookie, name: "sid", value: "a8f3", httpOnly: true },
      { ...cookie, name: "color", value: "blue", httpOnly: false },
    ]),
  });
  await session.close();
}, 30_000);
