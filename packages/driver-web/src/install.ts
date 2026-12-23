import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Browser } from "@probevia/schema";
import { chromium, firefox, webkit } from "playwright-core";

const browserTypes = { chromium, firefox, webkit };

export function isBrowserInstalled(browser: Browser): boolean {
  return existsSync(browserTypes[browser].executablePath());
}

export async function installBrowsers(
  browsers: readonly Browser[],
  extraArgs: readonly string[] = [],
): Promise<number> {
  const packageFile = createRequire(import.meta.url).resolve(
    "playwright-core/package.json",
  );
  const cli = join(dirname(packageFile), "cli.js");
  const child = spawn(
    process.execPath,
    [cli, "install", ...browsers, ...extraArgs],
    { stdio: "inherit" },
  );
  const [code] = await once(child, "exit");
  return code ?? 1;
}
