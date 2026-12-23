import { defaultSettings, type SessionOptions } from "@probevia/core";
import { chromium, firefox } from "playwright-core";
import { afterEach, expect, it, vi } from "vitest";
import {
  installBrowsers,
  isBrowserInstalled,
  webDriver,
} from "../src/index.js";

afterEach(() => vi.restoreAllMocks());

const options = (browser: "chromium" | "firefox"): SessionOptions => ({
  testFile: "a.probe.yaml",
  browser,
  headed: true,
  config: {
    root: ".",
    targets: {},
    variables: {},
    allowlist: [],
    settings: defaultSettings,
  },
});

it("says how to install a missing browser", async () => {
  vi.spyOn(firefox, "launch").mockRejectedValue(
    new Error("browserType.launch: Executable doesn't exist at /x"),
  );
  await expect(webDriver.open(options("firefox"))).rejects.toThrow(
    "probevia install-browsers firefox",
  );
});

it("passes on other launch problems, and the headed choice", async () => {
  const launch = vi
    .spyOn(chromium, "launch")
    .mockRejectedValue("browserType.launch: no display\nlog");
  await expect(webDriver.open(options("chromium"))).rejects.toThrow(
    "เปิด chromium ไม่ได้: no display",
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

it("runs the Playwright installer", async () => {
  expect(await installBrowsers(["chromium"], ["--dry-run"])).toBe(0);
}, 30_000);

it("tells if a browser is on this computer", () => {
  vi.spyOn(firefox, "executablePath").mockReturnValue("/no/such/browser");
  vi.spyOn(chromium, "executablePath").mockReturnValue(process.execPath);
  expect(isBrowserInstalled("firefox")).toBe(false);
  expect(isBrowserInstalled("chromium")).toBe(true);
});
