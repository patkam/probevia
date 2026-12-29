import { spawn } from "node:child_process";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright-core";
import {
  descendantsOf,
  listProcesses,
  waitFor,
  waitUntilGone,
} from "./processes.mjs";

const appName = /^probevia-deskto(p|p\.exe)?$/i;
const debugPort = 9333;
const canDrive = process.platform === "win32";

export async function findOpenedApp(timeoutMs) {
  const app = await waitFor(
    "the app to open",
    () => listProcesses().find(({ name }) => appName.test(name)),
    timeoutMs,
  );
  const findEngine = () =>
    descendantsOf(app.pid).find(({ name }) => name.startsWith("probevia-node"));
  // macOS checks a new app before it runs, which can take long on a runner
  await waitFor("the engine", findEngine, 3 * 60_000).catch((error) => {
    const names = descendantsOf(app.pid).map(({ name }) => name);
    throw new Error(`${error.message}, running: ${names.join(", ") || "none"}`);
  });
  if (!canDrive) {
    await sleep(3000);
    return { app };
  }
  const browser = await waitFor("the page", () =>
    chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`).catch(() => null),
  );
  const page = browser.contexts()[0].pages()[0];
  await page.getByText("Engine ready").waitFor();
  return { app, browser, page };
}

export async function openApp(command, args = []) {
  const started = spawn(command, args, {
    stdio: "inherit",
    shell: canDrive && !command.endsWith(".exe"),
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${debugPort}`,
    },
  });
  started.on("error", (error) => {
    throw error;
  });
  return findOpenedApp(15 * 60_000);
}

export async function closeAndCheck({ app, browser }, close) {
  const family = [app, ...descendantsOf(app.pid)];
  console.log(`running: ${family.map(({ name }) => name).join(", ")}`);
  await browser?.close();
  close(app.pid);
  await waitUntilGone(family);
  console.log("closed, nothing left running");
}

export async function showWhereItStopped(browser, pictures) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (!page) return;
  await page.screenshot({ path: join(pictures, "stopped.png") });
  console.error(`the page when it stopped:\n${await page.innerText("body")}`);
}
