import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Har, Settings } from "@probevia/schema";
import { beforeAll, describe, expect, it } from "vitest";
import {
  convertToMp4,
  type Driver,
  type DriverSession,
  findFfmpeg,
  prepareRun,
  run,
  type SessionOptions,
} from "../src/index.js";
import { project } from "./helpers.js";

let ffmpeg: string[];
let film: Buffer;

async function describeVideo(file: string): Promise<string> {
  const result = await promisify(execFile)(ffmpeg[0] as string, [
    ...["-hide_banner", "-i", file, "-f", "null", "-"],
  ]);
  return result.stderr;
}

beforeAll(async () => {
  ffmpeg = await findFfmpeg();
  const file = join(await project(), "film.webm");
  await promisify(execFile)(ffmpeg[0] as string, [
    ...["-f", "lavfi", "-i", "testsrc=size=320x180:rate=25:duration=1"],
    ...["-c:v", "libvpx", "-deadline", "realtime", file],
  ]);
  film = await readFile(file);
}, 60_000);

describe("MP4", () => {
  it("has the chosen size and frame rate", async () => {
    const dir = await project({});
    const source = join(dir, "a.webm");
    await writeFile(source, film);
    const convert = async (resolution: string, frameRate: number) => {
      const target = join(dir, `${resolution}.mp4`);
      await convertToMp4(source, target, { resolution, frameRate }, ffmpeg);
      return describeVideo(target);
    };
    const large = await convert("960x540", 15);
    expect(large).toMatch(/Video: h264.*yuv420p.*960x540.*15 fps/);
    expect(await convert("window", 30)).toMatch(/h264.*320x180.*30 fps/);
  }, 30_000);

  it("tries the next ffmpeg only when one is missing", async () => {
    const format = { resolution: "window", frameRate: 25 };
    const missing = ["no-such-ffmpeg-1", "no-such-ffmpeg-2"];
    await expect(convertToMp4("a", "b", format, missing)).rejects.toThrow(
      "ไม่พบ ffmpeg",
    );
    await expect(
      convertToMp4("none.webm", "b.mp4", format, ["no-such-ffmpeg", ...ffmpeg]),
    ).rejects.toThrow("none.webm");
    await expect(
      convertToMp4("a", "b", format, [process.execPath]),
    ).rejects.toThrow("bad option");
  });
});

interface Recorded {
  har?: string;
  video?: Buffer | false;
  earlierVideo?: Buffer;
  recording?: Awaited<ReturnType<NonNullable<DriverSession["stopRecording"]>>>;
  failures?: number;
}

const har = (startedDateTime: string): string =>
  JSON.stringify({
    log: {
      version: "1.2",
      creator: { name: "Playwright", version: "1" },
      entries: [
        {
          startedDateTime,
          time: 1,
          request: {
            method: "GET",
            url: "https://a.example/?q=pa55word",
            headers: [],
            cookies: [],
            queryString: [],
            bodySize: 0,
          },
          response: {
            status: 500,
            statusText: "",
            headers: [],
            cookies: [],
            content: { size: 3, mimeType: "text/plain", text: "bad" },
            redirectURL: "",
            bodySize: 3,
          },
        },
      ],
    },
  } satisfies Har);

async function record(settings: Settings, recorded: Recorded = {}) {
  const cwd = await project({
    ".env": "QA_PASSWORD=pa55word\n",
    "tests/a.probe.yaml":
      "name: a\nsteps:\n  - goto: https://a.example\n  - press: Enter\n",
  });
  const opened: SessionOptions[] = [];
  let failures = recorded.failures ?? 0;
  const driver: Driver = {
    open: async (options) => {
      opened.push(options);
      const dir = options.recording?.dir ?? "";
      const startedAt = Date.now() - 1000;
      return {
        execute: async (step) => {
          if (!("press" in step) || failures === 0) return;
          failures -= 1;
          throw new Error("broken");
        },
        screenshot: async () => Buffer.from("png"),
        stopRecording: async () => {
          await mkdir(dir, { recursive: true });
          const video = join(dir, "x.webm");
          if (recorded.video !== false) {
            const last = recorded.video ?? film;
            const earlier = failures > 0 ? recorded.earlierVideo : undefined;
            await writeFile(video, earlier ?? last);
          }
          const file = join(dir, "network.har");
          await writeFile(file, recorded.har ?? har(new Date().toISOString()));
          return (
            recorded.recording ?? {
              video: { file: video, startedAt },
              har: file,
            }
          );
        },
        close: async () => {},
      };
    },
  };
  const warnings: string[] = [];
  const { EventEmitter } = await import("node:events");
  const events = new EventEmitter() as never as NonNullable<
    Parameters<typeof run>[2]
  >["events"];
  events?.on("warning", (message) => warnings.push(message));
  const prepared = await prepareRun({
    cwd,
    overrides: { ...settings, retries: 1 },
  });
  const result = await run(prepared, driver, { events });
  const [test] = result.tests;
  if (!test) throw new Error("expected a test");
  return { test, warnings, opened, dir: result.dir };
}

describe("video modes", () => {
  it("asks the driver for what the settings want, and cleans up", async () => {
    const { opened } = await record({
      capture: { video: "off" },
      network: false,
    });
    const recording = opened[0]?.recording;
    expect(recording).toMatchObject({ video: false, network: false });
    await expect(readdir(dirname(recording?.dir ?? ""))).rejects.toThrow(
      "ENOENT",
    );
  });

  it("removes the recordings when the process exits during a run", async () => {
    const before = process.listeners("exit");
    let left: string[] | undefined;
    const prepared = await prepareRun({
      cwd: await project({
        "tests/a.probe.yaml": "name: a\nsteps:\n  - press: Enter\n",
      }),
      processEnv: {},
    });
    await run(prepared, {
      open: async ({ recording }) => ({
        execute: async () => {
          const dir = recording?.dir ?? "";
          await mkdir(dir, { recursive: true });
          const added = process
            .listeners("exit")
            .filter((listener) => !before.includes(listener));
          for (const listener of added) listener(130);
          left = await readdir(dirname(dir)).catch(() => []);
        },
        screenshot: async () => Buffer.from("png"),
        close: async () => {},
      }),
    });
    expect(left).toEqual([]);
    expect(process.listeners("exit")).toEqual(before);
  });

  it("keeps every video as MP4 with the time of each step", async () => {
    const { test, warnings, dir } = await record({
      capture: { video: "always" },
    });
    expect(test.video).toBe("assets/01-a-chromium/video.mp4");
    expect(await describeVideo(join(dir, test.video ?? ""))).toContain("h264");
    for (const { videoTimeMs } of test.steps) {
      expect(videoTimeMs).toBeGreaterThanOrEqual(1000);
      expect(videoTimeMs).toBeLessThan(1500);
    }
    expect(warnings).toEqual([]);
  }, 30_000);

  it("keeps only failures by default, from the last attempt", async () => {
    const flaky = await record({}, { failures: 1 });
    expect(flaky.test).toMatchObject({ status: "passed", flaky: true });
    expect(flaky.test.video).toBeUndefined();
    expect(flaky.test.steps[0]?.videoTimeMs).toBeUndefined();
    expect(await readdir(join(flaky.dir, "assets/01-a-chromium"))).toEqual([
      "network.har",
      "network.js",
    ]);
    const failed = await record(
      {},
      { failures: 2, earlierVideo: Buffer.from("video of the first attempt") },
    );
    expect(failed.test).toMatchObject({
      status: "failed",
      attempts: [{ status: "failed" }, { status: "failed" }],
      video: "assets/01-a-chromium/video.mp4",
    });
    expect(failed.test.videoError).toBeUndefined();
    expect(failed.opened).toHaveLength(2);
  }, 30_000);

  it("keeps WebM and warns when it cannot convert", async () => {
    const { test, warnings, dir } = await record(
      { capture: { video: "always" } },
      { video: Buffer.from("not a video") },
    );
    expect(test.status).toBe("passed");
    expect(test.video).toBe("assets/01-a-chromium/video.webm");
    expect(test.videoError).toContain("แปลงเป็น MP4 ไม่ได้");
    expect(await readFile(join(dir, test.video ?? ""), "utf8")).toBe(
      "not a video",
    );
    expect(warnings).toEqual([expect.stringContaining("WebM")]);
    expect(warnings[0]).not.toContain("\n");
  });

  it("warns when there is no video at all", async () => {
    const always: Settings = { capture: { video: "always" } };
    const gone = await record(always, { video: false });
    expect(gone.test.video).toBeUndefined();
    expect(gone.warnings).toEqual([
      expect.stringContaining("บันทึก video ไม่ได้: ENOENT"),
    ]);
    const refused = await record(always, {
      recording: { videoError: "no pa55word", networkError: "closed" },
    });
    expect(refused.test).toMatchObject({
      status: "passed",
      videoError: "no ••••",
      networkError: "closed",
    });
    expect(refused.warnings).toEqual([
      "บันทึก video ไม่ได้: no ••••",
      "บันทึก network ไม่ได้: closed",
    ]);
  });
});

describe("network", () => {
  it("writes the HAR of the test, and the same data for the report", async () => {
    const { test, dir } = await record({ capture: { video: "off" } });
    expect(test.network).toEqual({
      har: "assets/01-a-chromium/network.har",
      script: "assets/01-a-chromium/network.js",
      requests: 1,
      failed: 1,
      bytes: 3,
    });
    const read = (path = "") => readFile(join(dir, path), "utf8");
    const json = await read(test.network?.har);
    expect(JSON.parse(json).log.entries[0]).toMatchObject({
      _probeviaStep: 2,
      request: { url: "https://a.example/?q=••••" },
    });
    expect(await read(test.network?.script)).toBe(
      `globalThis.__probeviaNetwork(${json});\n`,
    );
  });

  it("does not fail the test when the HAR is broken", async () => {
    const { test, warnings } = await record(
      { capture: { video: "off" } },
      { har: "{" },
    );
    expect(test.status).toBe("passed");
    expect(test.network).toBeUndefined();
    expect(warnings).toEqual([expect.stringContaining("network ไม่ได้")]);
  });
});

describe("storage", () => {
  async function runWithStorage(
    settings: Settings,
    readStorage: DriverSession["readStorage"],
  ) {
    const cwd = await project({
      "tests/a.probe.yaml":
        "name: a\nsteps:\n  - goto: https://a.example\n  - press: Enter\n",
    });
    const prepared = await prepareRun({ cwd, overrides: settings });
    const { tests } = await run(prepared, {
      open: async () => ({
        execute: async () => {},
        screenshot: async () => Buffer.from("png"),
        ...(readStorage ? { readStorage } : {}),
        close: async () => {},
      }),
    });
    return tests[0]?.steps.map(({ storage }) => storage?.changes);
  }

  it("keeps what each step changed", async () => {
    let reads = 0;
    const read = async () => {
      reads += 1;
      return {
        origin: "https://a.example",
        localStorage: { count: String(reads) },
        cookies: [],
      };
    };
    expect(await runWithStorage({}, read)).toMatchObject([
      [{ key: "count", change: "added", value: "1" }],
      [{ key: "count", change: "changed", value: "2" }],
    ]);
    expect(await runWithStorage({ storage: false }, read)).toEqual([
      undefined,
      undefined,
    ]);
    expect(reads).toBe(2);
  });

  it("goes on when values cannot be read", async () => {
    const nothing = [undefined, undefined];
    expect(await runWithStorage({}, async () => undefined)).toEqual(nothing);
    const broken = async () => {
      throw new Error("navigating");
    };
    expect(await runWithStorage({}, broken)).toEqual(nothing);
  });
});
