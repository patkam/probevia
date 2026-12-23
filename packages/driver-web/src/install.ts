import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { ownProcessGroup, stopTree } from "@probevia/core";
import type { DownloadableBrowser } from "@probevia/schema";
import { incompleteFolders, registryDirectory } from "./browsers.js";

const downloadLine = /^Downloading (.+?) from /;
const progressLine = /(\d+)% of ([\d.]+) MiB/;
const removeOptions = { recursive: true, force: true, maxRetries: 5 };

export interface DownloadProgress {
  file: number;
  percent: number;
  megabytes: number;
}

export interface DownloadOptions {
  signal: AbortSignal;
  onProgress(progress: DownloadProgress): void;
}

function installerCommand(
  browsers: readonly DownloadableBrowser[],
  extraArgs: readonly string[] = [],
): string[] {
  const packageFile = createRequire(import.meta.url).resolve(
    "playwright-core/package.json",
  );
  const cli = join(dirname(packageFile), "cli.js");
  return [cli, "install", ...browsers, ...extraArgs];
}

export async function installBrowsers(
  browsers: readonly DownloadableBrowser[],
  extraArgs: readonly string[] = [],
): Promise<number> {
  const child = spawn(process.execPath, installerCommand(browsers, extraArgs), {
    stdio: "inherit",
  });
  const [code] = await once(child, "exit");
  return code ?? 1;
}

export async function downloadBrowser(
  browser: DownloadableBrowser,
  { signal, onProgress }: DownloadOptions,
): Promise<boolean> {
  const temporary = await mkdtemp(join(tmpdir(), "probevia-browser-"));
  const child = spawn(process.execPath, installerCommand([browser]), {
    stdio: ["ignore", "pipe", "ignore"],
    detached: ownProcessGroup,
    windowsHide: true,
    env: {
      ...process.env,
      TMPDIR: temporary,
      TEMP: temporary,
      TMP: temporary,
    },
  });
  const stop = () => {
    if (child.pid !== undefined) stopTree(child.pid, "SIGKILL");
  };
  const files = new Set<string>();
  createInterface({ input: child.stdout }).on("line", (line) => {
    const [, name] = downloadLine.exec(line) ?? [];
    if (name !== undefined) files.add(name);
    const [, percent, megabytes] = progressLine.exec(line) ?? [];
    if (percent === undefined) return;
    onProgress({
      file: files.size,
      percent: Number(percent),
      megabytes: Number(megabytes),
    });
  });
  process.once("exit", stop);
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();
  try {
    const [code] = await once(child, "close");
    if (code === 0) return true;
    const leftovers = incompleteFolders(browser);
    if (files.size > 0) leftovers.push(join(registryDirectory, "__dirlock"));
    await Promise.all(leftovers.map((path) => rm(path, removeOptions)));
    return false;
  } finally {
    process.off("exit", stop);
    signal.removeEventListener("abort", stop);
    await rm(temporary, removeOptions).catch(() => {});
  }
}
