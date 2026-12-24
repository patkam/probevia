import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultSettings, type SessionOptions } from "@probevia/core";
import type { Browser } from "@probevia/schema";
import { chromium, firefox } from "playwright-core";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { registry } from "../src/browsers.js";
import {
  installBrowsers,
  isBrowserInstalled,
  webDriver,
} from "../src/index.js";

const downloaded = await mkdtemp(join(tmpdir(), "probevia-installed-"));
await writeFile(join(downloaded, "INSTALLATION_COMPLETE"), "");
afterAll(() => rm(downloaded, { recursive: true, force: true }));

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

function pretendInstalled(...browsers: Browser[]) {
  const places = {
    chrome: ["chrome"],
    msedge: ["msedge"],
    chromium: ["chromium", "chromium-headless-shell"],
    firefox: ["firefox"],
  };
  for (const [browser, names] of Object.entries(places)) {
    const installed = browsers.includes(browser as Browser);
    for (const name of names) {
      const place = registry.findExecutable(name);
      vi.spyOn(place, "executablePath").mockReturnValue(
        installed ? process.execPath : undefined,
      );
      if (place.directory !== undefined) {
        const { directory } = place;
        place.directory = downloaded;
        cleanups.push(() => {
          place.directory = directory;
        });
      }
    }
  }
}

const options = (browser: Browser): SessionOptions => ({
  testFile: "a.probe.yaml",
  browser,
  headed: true,
  config: {
    root: ".",
    targets: {},
    variables: {},
    mcpEnabled: true,
    allowlist: [],
    pools: {},
    settings: defaultSettings,
  },
});

it("says how to install a missing browser", async () => {
  const missing = new Error("Executable doesn't exist at /x");
  vi.spyOn(firefox, "launch").mockRejectedValue(missing);
  vi.spyOn(chromium, "launch").mockRejectedValue(missing);
  pretendInstalled();
  await expect(webDriver.open(options("firefox"))).rejects.toThrow(
    "probevia install-browsers firefox",
  );
  await expect(webDriver.open(options("chrome"))).rejects.toThrow(
    /ไม่พบ Google Chrome .*probevia install-browsers chromium/,
  );
});

it("passes on other launch problems, and the headed choice", async () => {
  const launch = vi
    .spyOn(chromium, "launch")
    .mockRejectedValue("browserType.launch: no display\nlog");
  pretendInstalled("chromium");
  await expect(webDriver.open(options("chromium"))).rejects.toThrow(
    "เปิด Chromium ไม่ได้: no display",
  );
  expect(launch).toHaveBeenCalledWith({ headless: false });
});

it("closes the browser when a page cannot open", async () => {
  const close = vi.fn(async () => {});
  const newContext = async () => {
    throw new Error("broken");
  };
  vi.spyOn(chromium, "launch").mockResolvedValue({
    newContext,
    close,
  } as never);
  await expect(webDriver.open(options("chromium"))).rejects.toThrow("broken");
  expect(close).toHaveBeenCalledOnce();
});

it("gives up when a page never opens, even if the browser cannot close", async () => {
  vi.useFakeTimers();
  cleanups.push(() => vi.useRealTimers());
  const close = vi.fn(() => new Promise(() => {}));
  const newPage = () => new Promise(() => {});
  vi.spyOn(chromium, "launch").mockResolvedValue({
    newContext: async () => ({ newPage, on: () => {} }),
    close,
  } as never);
  const opening = expect(webDriver.open(options("chromium"))).rejects.toThrow(
    "Chromium ค้างตอนเปิดหน้าใหม่ รอแล้ว 30 วินาที",
  );
  await vi.advanceTimersByTimeAsync(40_000);
  await opening;
  expect(close).toHaveBeenCalledOnce();
});

it("runs the Playwright installer", async () => {
  expect(await installBrowsers(["chromium"], ["--dry-run"])).toBe(0);
}, 30_000);

it("chooses Chrome, then Edge, then the downloaded Chromium", () => {
  pretendInstalled("chrome", "msedge");
  expect(webDriver.defaultBrowser?.()).toBe("chrome");
  vi.restoreAllMocks();
  pretendInstalled("msedge", "chromium");
  expect(webDriver.defaultBrowser?.()).toBe("msedge");
  vi.restoreAllMocks();
  pretendInstalled("chromium");
  expect(webDriver.defaultBrowser?.()).toBe("chromium");
  vi.restoreAllMocks();
  pretendInstalled();
  expect(webDriver.defaultBrowser?.()).toBe("chrome");
  expect(isBrowserInstalled("chrome")).toBe(false);
  expect(isBrowserInstalled("firefox")).toBe(false);
});

it("opens the Chrome of this computer through its channel", async () => {
  const launch = vi.spyOn(chromium, "launch").mockRejectedValue("no display");
  pretendInstalled("chrome");
  await expect(webDriver.open(options("chrome"))).rejects.toThrow(
    "เปิด Google Chrome ไม่ได้: no display",
  );
  expect(launch).toHaveBeenCalledWith({ headless: false, channel: "chrome" });
});

it("records video with the bundled ffmpeg when Playwright has none", async () => {
  const { provideFfmpeg } = await import("../src/browsers.js");
  const ffmpeg = registry.findExecutable("ffmpeg");
  const { executablePathOrDie } = ffmpeg;
  cleanups.push(() => {
    ffmpeg.executablePathOrDie = executablePathOrDie;
  });
  vi.spyOn(ffmpeg, "executablePath").mockReturnValue("/no/such/ffmpeg");
  await provideFfmpeg();
  expect(existsSync(ffmpeg.executablePathOrDie("javascript"))).toBe(true);
});
