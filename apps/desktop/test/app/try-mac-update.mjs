import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  checkInFront,
  describePage,
  press,
  see,
  takePicture,
} from "./mac-page.mjs";
import { closeAndCheck, findOpenedApp } from "./opened-app.mjs";
import {
  closeWindow,
  descendantsOf,
  waitFor,
  waitUntilGone,
} from "./processes.mjs";
import { startUpdateServer } from "./start-update-server.mjs";

const [older, archive, signature, system] = process.argv.slice(2);
const app = "/Applications/Probevia.app";
const contents = join(app, "Contents");
const shop = join(import.meta.dirname, "../../../../examples/demo-shop");
const pictures = resolve("app-pictures");
const saved = join(
  homedir(),
  "Library/Application Support/dev.probevia.desktop/probevia.json",
);
const { version } = JSON.parse(
  await readFile(join(import.meta.dirname, "../../package.json"), "utf8"),
);

const versionOnDisk = () =>
  execFileSync(
    "plutil",
    [
      "-extract",
      "CFBundleShortVersionString",
      "raw",
      join(contents, "Info.plist"),
    ],
    { encoding: "utf8" },
  ).trim();

function startMcp() {
  return spawn(
    join(contents, "MacOS/probevia-node"),
    [join(contents, "Resources/engine/dist/cli.mjs"), "mcp", "--project", shop],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
}

const isStillOpening = () =>
  execFileSync("ps", ["-A", "-ww", "-o", "args="], {
    encoding: "utf8",
  }).includes("open-probevia");

const openingLog = () =>
  readFile(join(tmpdir(), "probevia-update.log"), "utf8").catch(() => "none");

const projectsIn = async () =>
  JSON.stringify(JSON.parse(await readFile(saved, "utf8")).state.projects);

await mkdir(pictures, { recursive: true });
await rm(app, { recursive: true, force: true });
execFileSync("ditto", [older, app]);
const projects = await projectsIn();
const server = await startUpdateServer(system, resolve(archive), signature);
const mcp = startMcp();
const mcpClosed = new Promise((closed) => mcp.once("exit", closed));
try {
  execFileSync("open", ["-a", app]);
  const old = await findOpenedApp(60_000);
  await press(`Update to ${version}`);
  await see("Update and reopen");
  takePicture(join(pictures, "update.png"));
  await press("Update and reopen");
  await see(
    "The update did not work, and you still have the old version. Check your internet connection and try again.",
  );
  takePicture(join(pictures, "update-altered.png"));
  if (versionOnDisk() !== "0.0.9") throw new Error("the old app has changed");
  if (mcp.exitCode !== null) throw new Error("the MCP server is not running");
  console.log("the app refused a file that was changed on the way");

  await server.serveGenuine();
  const family = [old.app, ...descendantsOf(old.app.pid)];
  const begin = performance.now();
  await press("Update and reopen");
  await waitUntilGone(family, 90_000);
  const updated = await findOpenedApp(60_000);
  const seconds = ((performance.now() - begin) / 1000).toFixed(1);
  console.log(`the app updated and opened again in ${seconds} s`);
  await waitFor("the opener to end", () => !isStillOpening());
  console.log(`tries that did not open it: ${(await openingLog()) || "none"}`);
  await checkInFront();
  console.log("the new version is in front, with one icon in the Dock");
  await mcpClosed;
  if (versionOnDisk() !== version) throw new Error(`it is ${versionOnDisk()}`);
  execFileSync("codesign", ["--verify", "--deep", "--strict", app]);
  await press("Settings");
  await see(`Probevia ${version}`);
  takePicture(join(pictures, "updated.png"));
  if ((await projectsIn()) !== projects)
    throw new Error("the projects changed");
  await closeAndCheck(updated, closeWindow);
} catch (error) {
  takePicture(join(pictures, "stopped.png"));
  console.error(`the page when it stopped:\n${describePage()}`);
  console.error(`the log of the update:\n${await openingLog()}`);
  throw error;
} finally {
  mcp.kill();
  await rm(app, { recursive: true, force: true });
}
process.exit(0);
