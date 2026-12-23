import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { webDriver } from "@probevia/driver-web";
import { createServer, type McpOptions } from "../src/index.js";

export const example = resolve(
  import.meta.dirname,
  "../../../examples/demo-shop",
);

export const browser = process.env.PROBEVIA_TEST_BROWSER ?? "chromium";

export interface Shop {
  url: string;
  close(): Promise<void>;
}

export async function startShop(): Promise<Shop> {
  const server = pathToFileURL(join(example, "server.mjs")).href;
  return (await import(server)).startShop();
}

export async function shopProject(url: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "probevia-mcp-"));
  await writeFile(
    join(dir, "probevia.config.yaml"),
    `version: 1
name: ร้าน
targets:
  shop-web:
    baseUrl: ${url}
settings:
  timeout: 5s
  browser: ${browser}
environments:
  local: { variables: { keyword: หูฟัง } }
`,
  );
  await cp(join(example, "failing"), join(dir, "failing"), { recursive: true });
  return dir;
}

export const removeFolder = (dir: string) =>
  rm(dir, { recursive: true, force: true, maxRetries: 3 });

export interface Connection {
  client: Client;
  call(name: string, input?: object): Promise<{ ok: boolean; text: string }>;
  close(): Promise<void>;
}

export async function connect(
  options: Partial<McpOptions> & { project: string },
): Promise<Connection> {
  const { server, close } = createServer({
    version: "1.2.3",
    driver: webDriver,
    ...options,
  });
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(ours), client.connect(theirs)]);
  return {
    client,
    close,
    call: async (name, input = {}) => {
      const result = (await client.callTool({
        name,
        arguments: { ...input },
      })) as CallToolResult;
      const [content] = result.content;
      return {
        ok: !result.isError,
        text: content?.type === "text" ? content.text : "",
      };
    },
  };
}

export async function readLog(dir: string) {
  const folder = join(dir, "probevia-results/mcp-log");
  const [name = ""] = await readdir(folder);
  const text = await readFile(join(folder, name), "utf8");
  return {
    text,
    lines: text
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line)),
  };
}
