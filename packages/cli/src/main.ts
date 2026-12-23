#!/usr/bin/env node
import { installBrowsers, webDriver } from "@probevia/driver-web";
import { execute } from "./program.js";
import { askInitQuestions } from "./prompts.js";

process.exitCode = await execute(process.argv.slice(2), {
  cwd: process.cwd(),
  processEnv: process.env,
  interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  out: (text) => console.log(text),
  err: (text) => console.error(text),
  ask: askInitQuestions,
  driver: webDriver,
  installBrowsers,
});
