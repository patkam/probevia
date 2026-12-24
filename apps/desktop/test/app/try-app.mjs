import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkMcp } from "./mcp.mjs";
import { closeAndCheck, openApp, showWhereItStopped } from "./opened-app.mjs";
import { closeWindow } from "./processes.mjs";

const modes = ["--once", "--reopen"];
const mode = process.argv.find((argument) => modes.includes(argument));
const [command, ...args] = process.argv
  .slice(2)
  .filter((argument) => argument !== mode);
const identifier = "dev.probevia.desktop";
const root = resolve(import.meta.dirname, "../../../..");
const pictures = resolve("app-pictures");

const dataFolder = {
  win32: () => process.env.APPDATA,
  darwin: () => join(homedir(), "Library/Application Support"),
  linux: () => process.env.XDG_DATA_HOME ?? join(homedir(), ".local/share"),
}[process.platform]();

async function prepareProject() {
  const project = join(await mkdtemp(join(tmpdir(), "probevia-try-")), "shop");
  await cp(join(root, "examples/demo-shop"), project, { recursive: true });
  const config = join(project, "probevia.config.yaml");
  const text = await readFile(config, "utf8");
  await writeFile(
    config,
    text.replace("settings:\n", "settings:\n  capture: { video: always }\n"),
  );
  const state = {
    language: "en",
    projects: [{ path: project, name: "shop" }],
    current: project,
    environments: {},
  };
  await mkdir(join(dataFolder, identifier), { recursive: true });
  await writeFile(
    join(dataFolder, identifier, "probevia.json"),
    JSON.stringify({ state }),
  );
  return project;
}

async function checkBundledMcp(project) {
  const contents = resolve(command, "../..");
  const cli = join(contents, "Resources/engine/dist/cli.mjs");
  const probevia = {
    command: join(contents, "MacOS/probevia-node"),
    args: [cli, "mcp", "--project", project],
  };
  await checkMcp(JSON.stringify({ mcpServers: { probevia } }));
}

async function openResult(page) {
  await page.getByRole("button", { name: "See details" }).click();
  await page.getByText("Every step passed").waitFor();
  await page.getByRole("button", { name: "Video", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector("video")?.duration > 0,
  );
  await page.screenshot({ path: join(pictures, "result-video.png") });
  await page.getByRole("button", { name: "Network", exact: true }).click();
  await page.getByText(/\d+ of \d+ requests/).waitFor();
  await page.getByRole("tab", { name: "Response" }).click();
  await page.getByRole("button", { name: "Copy body", exact: true }).click();
  await page.getByRole("button", { name: "Copied" }).waitFor();
  await page.screenshot({ path: join(pictures, "result-network.png") });
  await page.getByRole("button", { name: "Storage", exact: true }).click();
  await page.getByRole("region", { name: "localStorage" }).waitFor();
  console.log("the video, network and storage of a run opened in the app");
}

async function runOneTest(page) {
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  await page.screenshot({ path: join(pictures, "dashboard-new.png") });
  await page.getByRole("button", { name: "Tests", exact: true }).click();
  await page.getByRole("button", { name: "Run ค้นหาสินค้า" }).first().click();
  await page.getByText("All passed").waitFor({ timeout: 60_000 });
  await page.screenshot({ path: join(pictures, "run.png") });
  await openResult(page);
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page.getByText("Passed 1 of 1 times").waitFor();
  await page.screenshot({ path: join(pictures, "dashboard.png") });
  await page.getByRole("button", { name: "Tests", exact: true }).click();
  await page.getByRole("table").waitFor();
  await page.screenshot({ path: join(pictures, "tests.png") });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const mcp = page.getByRole("region", { name: "MCP server for AI" });
  await checkMcp(await mcp.locator("pre").textContent());
  await mcp.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(pictures, "settings-mcp.png") });
  await page.getByRole("button", { name: "ไทย" }).first().click();
  await page.getByRole("heading", { name: "ตั้งค่า", exact: true }).waitFor();
  await page.screenshot({ path: join(pictures, "settings-th.png") });
  await page.getByRole("button", { name: "English" }).first().click();
  await page.getByRole("button", { name: "Tests", exact: true }).click();
  console.log("a test passed inside the app");
}

async function startAllTests(page) {
  await page.getByRole("button", { name: "Run all" }).click();
  await page.getByRole("button", { name: "I have read them, run" }).click();
  await page.getByRole("img", { name: "Passed" }).first().waitFor();
}

async function runInOldProject(page) {
  await page.getByText("Passed 1 of 1 times").waitFor();
  await page.getByRole("button", { name: "Tests", exact: true }).click();
  await page.getByRole("button", { name: "Run ค้นหาสินค้า" }).first().click();
  await page.getByText("All passed").waitFor({ timeout: 60_000 });
  await page.screenshot({ path: join(pictures, "after-update.png") });
  console.log("the project and its history are still here, and a test passed");
}

await mkdir(pictures, { recursive: true });
const project = mode === "--reopen" ? undefined : await prepareProject();
const shop = spawn(process.execPath, [
  join(root, "examples/demo-shop/server.mjs"),
]);
let opened;
try {
  const first = await openApp(command, args);
  opened = first.browser;
  if (mode === "--reopen") await runInOldProject(first.page);
  else if (first.page) {
    await runOneTest(first.page);
    if (mode !== "--once") await startAllTests(first.page);
  }
  await closeAndCheck(first, closeWindow);
  if (mode === undefined && !args.includes("dev")) {
    if (process.platform === "darwin") await checkBundledMcp(project);
    const second = await openApp(command, args);
    opened = second.browser;
    if (second.page) await startAllTests(second.page);
    await closeAndCheck(second, (pid) => process.kill(pid, "SIGKILL"));
  }
} catch (error) {
  await showWhereItStopped(opened, pictures).catch(() => undefined);
  throw error;
} finally {
  shop.kill();
}
process.exit(0);
