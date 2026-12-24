import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { engine, folder, shop, writeFiles } from "./helpers.js";

it("tells how to connect Claude Desktop and what the AI may open", async () => {
  const { client } = await engine();
  const path = await shop();
  const { mcp } = await client.call("project.settings", { path });
  expect(mcp).toMatchObject({ enabled: true, allowlist: ["shop.example.com"] });
  expect(JSON.parse(mcp.setupText)).toEqual({
    mcpServers: {
      probevia: {
        command: "/app/node",
        args: ["/app/cli.mjs", "mcp", "--project", path],
      },
    },
  });
  const changed = await client.call("project.update", {
    path,
    changes: [
      { path: ["mcp", "enabled"], value: false },
      { path: ["mcp", "allowlist"], value: [] },
    ],
  });
  expect(changed.mcp).toMatchObject({ enabled: false, allowlist: [] });
  await expect(
    client.call("project.update", {
      path,
      changes: [{ path: ["mcp", "allowlist"], value: ["https://a/b"] }],
    }),
  ).rejects.toMatchObject({ reason: "problems" });
});

it("still shows the settings when a value is missing", async () => {
  const { client } = await engine();
  const path = await folder({
    "probevia.config.yaml":
      'version: 1\nname: x\ntargets:\n  web: { baseUrl: "https://a.example.com" }\n  api: { baseUrl: "${env.API}" }\n',
  });
  const { mcp } = await client.call("project.settings", { path });
  expect(mcp.allowlist).toEqual(["a.example.com"]);
  expect(await client.call("mcp.latestLog", { path })).toEqual({ file: null });
});

it("finds the latest log", async () => {
  const { client } = await engine();
  const path = await shop();
  const log = () => client.call("mcp.latestLog", { path });
  expect(await log()).toEqual({ file: null });
  const logs = "probevia-results/mcp-log";
  await writeFiles(path, {
    [`${logs}/2026-01-02.jsonl`]: "",
    [`${logs}/2026-01-10.jsonl`]: "",
    [`${logs}/notes.txt`]: "",
  });
  expect(await log()).toEqual({ file: join(path, logs, "2026-01-10.jsonl") });
});

it("ships a command that answers an AI and obeys the settings", async () => {
  const cli = fileURLToPath(new URL("../dist/dist/cli.mjs", import.meta.url));
  const { client } = await engine({ cli: [process.execPath, cli] });
  const path = await shop();
  const { mcp } = await client.call("project.settings", { path });
  const { command, args } = JSON.parse(mcp.setupText).mcpServers.probevia;
  const child = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  let id = 0;
  const ask = async (method: string, params: object) => {
    id += 1;
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`,
    );
    return JSON.parse((await lines.next()).value).result;
  };
  await ask("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  const { tools } = await ask("tools/list", {});
  expect(tools).toContainEqual(expect.objectContaining({ name: "run_tests" }));
  const list = () => ask("tools/call", { name: "list_tests", arguments: {} });
  expect((await list()).isError).toBeUndefined();
  const turn = (value: boolean) =>
    client.call("project.update", {
      path,
      changes: [{ path: ["mcp", "enabled"], value }],
    });
  await turn(false);
  expect(await list()).toMatchObject({
    isError: true,
    content: [{ text: expect.stringContaining("ปิดอยู่") }],
  });
  await turn(true);
  expect((await list()).isError).toBeUndefined();
  const { file } = await client.call("mcp.latestLog", { path });
  expect((await readFile(file ?? "", "utf8")).trim().split("\n")).toHaveLength(
    3,
  );
  const exit = once(child, "exit");
  child.stdin.end();
  await exit;
}, 60_000);
