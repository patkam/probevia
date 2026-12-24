import { createRequire } from "node:module";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "@probevia/mcp";
import { buildProgram, type CliContext } from "probevia";
import {
  describeCommands,
  describeConfig,
  describeTest,
  describeTools,
  type Schema,
} from "./describe.ts";

const load = createRequire(import.meta.url);

async function listTools() {
  const { server, close } = createServer({
    project: ".",
    version: "0",
    driver: {} as Parameters<typeof createServer>[0]["driver"],
  });
  const client = new Client({ name: "docs", version: "0" });
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(theirs), client.connect(ours)]);
  const { tools } = await client.listTools();
  await client.close();
  await close();
  return tools;
}

export async function buildReference() {
  const probe = load("@probevia/schema/probe.schema.json") as Schema;
  const config = load("@probevia/schema/config.schema.json") as Schema;
  return {
    ...describeTest(probe),
    config: describeConfig(config),
    commands: describeCommands(buildProgram({} as CliContext, () => {})),
    tools: describeTools(await listTools()),
  };
}

export type Reference = Awaited<ReturnType<typeof buildReference>>;
