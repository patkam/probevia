import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import {
  closeAndCheck,
  findOpenedApp,
  openApp,
  showWhereItStopped,
} from "./opened-app.mjs";
import { closeWindow, descendantsOf, waitUntilGone } from "./processes.mjs";

const [command, installer, signature] = process.argv.slice(2);
const port = 4180;
const shop = join(import.meta.dirname, "../../../../examples/demo-shop");
const pictures = resolve("app-pictures");
const scripts = join(import.meta.dirname, "../../scripts");
const { version } = JSON.parse(
  await readFile(join(import.meta.dirname, "../../package.json"), "utf8"),
);
const announcement = execFileSync(process.execPath, [
  join(scripts, "announce-update.mjs"),
  signature,
  `http://127.0.0.1:${port}/${basename(installer)}`,
]).toString();
const server = new Worker(new URL("update-server.mjs", import.meta.url), {
  workerData: { announcement, installer, port },
});
await once(server, "message");

function startMcp() {
  const folder = dirname(command);
  return spawn(
    join(folder, "probevia-node.exe"),
    [join(folder, "engine/dist/cli.mjs"), "mcp", "--project", shop],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
}

await mkdir(pictures, { recursive: true });
let opened;
const mcp = startMcp();
const mcpClosed = new Promise((closed) => mcp.once("exit", closed));
try {
  const old = await openApp(command);
  opened = old.browser;
  const { page } = old;
  await page.getByRole("button", { name: `Update to ${version}` }).click();
  await page.screenshot({ path: join(pictures, "update.png") });
  const install = page.getByRole("button", { name: "Update and reopen" });
  await install.click();
  await page.getByText("The update did not work").waitFor({ timeout: 60_000 });
  await page.screenshot({ path: join(pictures, "update-altered.png") });
  console.log("the app refused an installer that was changed on the way");

  server.postMessage("serve genuine");
  await once(server, "message");
  if (mcp.exitCode !== null) throw new Error("the MCP server is not running");
  const family = [old.app, ...descendantsOf(old.app.pid)];
  const begin = performance.now();
  await install.click();
  await waitUntilGone(family, 90_000);
  const updated = await findOpenedApp(3 * 60_000);
  opened = updated.browser;
  const seconds = ((performance.now() - begin) / 1000).toFixed(1);
  console.log(`the app updated and opened again in ${seconds} s`);
  await mcpClosed;
  const log = await readFile(join(tmpdir(), "probevia-update.log"), "utf16le");
  if (!log.includes("InstallValidate")) throw new Error("no installer log");
  await updated.page
    .getByRole("button", { name: "Settings", exact: true })
    .click();
  await updated.page.getByText(`Probevia ${version}`).waitFor();
  await updated.page.screenshot({ path: join(pictures, "updated.png") });
  await closeAndCheck(updated, closeWindow);
} catch (error) {
  await showWhereItStopped(opened, pictures).catch(() => undefined);
  throw error;
} finally {
  mcp.kill();
}
process.exit(0);
