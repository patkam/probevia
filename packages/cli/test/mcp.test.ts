import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type CliContext, execute, type McpFlags } from "../src/index.js";

let cwd: string;
let site: Server;
let url: string;
let openPages = 0;

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "probevia-stdio-"));
  openPages = 0;
  site = createServer((request, response) => {
    if (request.url === "/never-ends") {
      openPages += 1;
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(": open\n\n");
      response.on("close", () => {
        openPages -= 1;
      });
      return;
    }
    response.setHeader("content-type", "text/html");
    response.end("<script>new EventSource('/never-ends')</script><h1>hi</h1>");
  });
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  url = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  const browser = process.env.PROBEVIA_TEST_BROWSER ?? "chromium";
  await writeFile(
    join(cwd, "probevia.config.yaml"),
    `version: 1\nname: x\ntargets: { web: { baseUrl: "${url}" } }\nsettings: { browser: ${browser} }\n`,
  );
});

afterEach(async () => {
  site.closeAllConnections();
  site.close();
  await rm(cwd, { recursive: true, force: true, maxRetries: 5 });
});

const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

it("serves a real client and leaves nothing behind when it closes", async () => {
  await mkdir(join(cwd, "tests"));
  await writeFile(
    join(cwd, "tests/loud.probe.ts"),
    `import { test } from "@probevia/test";
console.log("printed while loading");
test("loud", async (page) => {
  console.log("printed while running");
  await page.goto("/");
});
`,
  );
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      resolve(import.meta.dirname, "../dist/main.js"),
      "mcp",
      "--project",
      cwd,
    ],
    env: process.env as Record<string, string>,
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (chunk) => {
    stderr += chunk;
  });
  const client = new Client({ name: "test", version: "1" });
  const problems: Error[] = [];
  client.onerror = (error) => problems.push(error);
  await client.connect(transport);
  const pid = transport.pid as number;
  const ran = await client.callTool({ name: "run_tests", arguments: {} });
  expect(JSON.stringify(ran.content)).toContain('\\"status\\": \\"passed\\"');
  await client.callTool({ name: "web_open", arguments: { url: "/" } });
  await vi.waitFor(() => expect(openPages).toBeGreaterThan(0), 5000);
  expect(problems).toEqual([]);
  expect(stderr).toContain("printed while loading");
  expect(stderr).toContain("printed while running");
  await client.close();
  await vi.waitFor(() => {
    expect(isRunning(pid)).toBe(false);
    expect(openPages).toBe(0);
  }, 10_000);
}, 90_000);

it("passes the folders and the environment to the server", async () => {
  const context: CliContext = {
    cwd,
    processEnv: {},
    interactive: false,
    write: () => {},
    out: () => {},
    err: () => {},
    ask: async () => undefined,
  };
  const received: McpFlags[] = [];
  const serveMcp = async (flags: McpFlags) => {
    received.push(flags);
  };
  expect(await execute(["mcp"], { ...context, serveMcp })).toBe(0);
  const flags = ["--project", "shop", "--projects-dir", "..", "--env", "dev"];
  await execute(["mcp", ...flags], { ...context, serveMcp });
  expect(received).toEqual([
    { project: cwd },
    {
      project: join(cwd, "shop"),
      projectsDir: resolve(cwd, ".."),
      envName: "dev",
    },
  ]);
  expect(await execute(["mcp"], context)).toBe(3);
});
