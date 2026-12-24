import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { connect, folder, token } from "./helpers.js";

const main = fileURLToPath(new URL("../dist/dist/main.mjs", import.meta.url));
let child: ChildProcess | undefined;

afterEach(() => child?.kill("SIGKILL"));

async function start() {
  child = spawn(process.execPath, [main], {
    env: { ...process.env, PROBEVIA_ENGINE_TOKEN: token },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const lines = createInterface({
    input: child.stdout as NodeJS.ReadableStream,
  });
  const [line] = await once(lines, "line");
  return { child, ...(await connect(JSON.parse(line).port)) };
}

function descendantsOf(pid: number): number[] {
  const command =
    process.platform === "win32"
      ? [
          "powershell",
          "-NoProfile",
          "-Command",
          'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }',
        ]
      : ["ps", "-A", "-o", "pid=,ppid="];
  const [program = "", ...args] = command;
  const rows = execFileSync(program, args, { encoding: "utf8" })
    .split("\n")
    .map((row) => row.trim().split(/\s+/).map(Number));
  const childrenOf = (parent: number): number[] =>
    rows.flatMap(([id = 0, owner]) =>
      owner === parent && id !== parent ? [id, ...childrenOf(id)] : [],
    );
  return childrenOf(pid);
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

it("runs a test in a real browser, and closes it when the app is gone", async () => {
  const site = createServer(() => {}).listen(0, "127.0.0.1");
  await once(site, "listening");
  const { port } = site.address() as AddressInfo;
  const path = await folder({
    "probevia.config.yaml": `version: 1\nname: x\ntargets: { web: { baseUrl: "http://127.0.0.1:${port}" } }\n`,
    "tests/a.probe.yaml": "name: a\nsteps:\n  - goto: /slow\n    timeout: 5m\n",
  });
  const request = once(site, "request");
  const { child: engine, client } = await start();
  await client.call("run.start", { path, language: "th" });
  await request;
  const pid = engine.pid as number;
  const started = descendantsOf(pid);
  expect(started.length).toBeGreaterThan(0);
  const exit = once(engine, "exit");
  engine.stdin?.end();
  expect(await exit).toEqual([0, null]);
  for (let tries = 0; tries < 50 && started.some(isAlive); tries += 1) {
    await sleep(100);
  }
  expect(started.filter(isAlive)).toEqual([]);
  site.closeAllConnections();
  site.close();
}, 180_000);

it("ships the command line next to the engine", async () => {
  const cli = fileURLToPath(new URL("../dist/dist/cli.mjs", import.meta.url));
  const manifest = await readFile(
    new URL("../../../packages/cli/package.json", import.meta.url),
    "utf8",
  );
  const path = await folder({});
  const run = (...args: string[]) =>
    execFileSync(process.execPath, [cli, ...args], {
      cwd: path,
      encoding: "utf8",
    });

  expect(run("--version").trim()).toBe(JSON.parse(manifest).version);
  run("init", "shop", "--url", "https://shop.example.com", "--yes");
  const config = join(path, "shop/probevia.config.yaml");
  expect(await readFile(config, "utf8")).toContain("https://shop.example.com");
});
