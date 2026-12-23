import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { findFfmpeg } from "@probevia/core";
import type { Browser, DownloadableBrowser } from "@probevia/schema";
import { type BrowserType, chromium, firefox, webkit } from "playwright-core";
import coreBundle from "playwright-core/lib/coreBundle";

export const { registryDirectory, registry } = coreBundle.registry;

export interface BrowserProduct {
  type: BrowserType;
  name: string;
  channel?: "chrome" | "msedge";
}

export const products: Readonly<Record<Browser, BrowserProduct>> = {
  chrome: { type: chromium, name: "Google Chrome", channel: "chrome" },
  msedge: { type: chromium, name: "Microsoft Edge", channel: "msedge" },
  chromium: { type: chromium, name: "Chromium" },
  firefox: { type: firefox, name: "Firefox" },
  webkit: { type: webkit, name: "WebKit" },
};

const downloadedParts: Readonly<Record<DownloadableBrowser, string[]>> = {
  chromium: ["chromium", "chromium-headless-shell"],
  firefox: ["firefox"],
  webkit: ["webkit"],
};

const preferred: readonly Browser[] = ["chrome", "msedge", "chromium"];

export function incompleteFolders(browser: DownloadableBrowser): string[] {
  return [...downloadedParts[browser], "ffmpeg", "winldd"].flatMap((part) => {
    const { directory } = registry.findExecutable(part);
    return directory === undefined || isComplete(directory) ? [] : [directory];
  });
}

function isComplete(directory: string): boolean {
  return existsSync(join(directory, "INSTALLATION_COMPLETE"));
}

export function isBrowserInstalled(browser: Browser): boolean {
  if (browser === "chrome" || browser === "msedge") {
    return registry.findExecutable(browser).executablePath() !== undefined;
  }
  return downloadedParts[browser].every((part) => {
    const { directory = "", executablePath } = registry.findExecutable(part);
    return isComplete(directory) && existsSync(executablePath() ?? "");
  });
}

export function defaultBrowser(): Browser {
  return preferred.find(isBrowserInstalled) ?? "chrome";
}

export function missingBrowserText(browser: Browser): string {
  const { name, channel } = products[browser];
  return channel
    ? `ไม่พบ ${name} ในเครื่องนี้ ให้ลง ${name} หรือโหลด Chromium จากหน้าตั้งค่าของแอป หรือด้วยคำสั่ง probevia install-browsers chromium แล้วเลือก browser นั้นแทน`
    : `ยังไม่ได้ลง ${name} ให้โหลดจากหน้าตั้งค่าของแอป หรือด้วยคำสั่ง probevia install-browsers ${browser} หรือเลือก browser อื่น`;
}

export async function provideFfmpeg(): Promise<void> {
  const ffmpeg = registry.findExecutable("ffmpeg");
  if (existsSync(ffmpeg.executablePath() ?? "")) return;
  const bundled = (await findFfmpeg()).find((file) => isAbsolute(file));
  if (bundled !== undefined) ffmpeg.executablePathOrDie = () => bundled;
}
