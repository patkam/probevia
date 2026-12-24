import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  closeAndCheck,
  findOpenedApp,
  openApp,
  showWhereItStopped,
} from "./opened-app.mjs";
import { closeWindow, descendantsOf, waitUntilGone } from "./processes.mjs";
import { startUpdateServer } from "./start-update-server.mjs";

const [command, installer, signature] = process.argv.slice(2);
const shop = join(import.meta.dirname, "../../../../examples/demo-shop");
const pictures = resolve("app-pictures");
const { version } = JSON.parse(
  await readFile(join(import.meta.dirname, "../../package.json"), "utf8"),
);
const server = await startUpdateServer("windows-x86_64", installer, signature);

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

  await server.serveGenuine();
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
