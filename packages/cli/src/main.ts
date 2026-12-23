#!/usr/bin/env node
import { constants } from "node:os";
import {
  installBrowsers,
  isBrowserInstalled,
  webDriver,
} from "@probevia/driver-web";
import { supportsColor } from "./color.js";
import { execute } from "./program.js";
import { askInitQuestions } from "./prompts.js";
import { version } from "./version.js";

for (const signal of ["SIGTERM", "SIGHUP"] as const) {
  process.once(signal, () => process.exit(128 + constants.signals[signal]));
}

process.exitCode = await execute(process.argv.slice(2), {
  cwd: process.cwd(),
  processEnv: process.env,
  interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  color: supportsColor(process.stdout.isTTY, process.env),
  write: (text) => process.stdout.write(text),
  out: (text) => console.log(text),
  err: (text) => console.error(text),
  ask: askInitQuestions,
  driver: webDriver,
  isBrowserInstalled,
  installBrowsers,
  serveMcp: async (flags) => {
    const { claimStdout, serveStdio } = await import("@probevia/mcp");
    const stopped = new AbortController();
    process.once("SIGINT", () => stopped.abort());
    await serveStdio({
      ...flags,
      version,
      driver: webDriver,
      processEnv: process.env,
      input: process.stdin,
      output: claimStdout(process.stdout, process.stderr),
      stopped: stopped.signal,
    });
    process.exit(0);
  },
});
