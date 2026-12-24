import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

export async function checkMcp(setupText) {
  const { command, args } = JSON.parse(setupText).mcpServers.probevia;
  const server = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: server.stdout })[
    Symbol.asyncIterator
  ]();
  const ask = async (id, method, params) => {
    server.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`,
    );
    return JSON.parse((await lines.next()).value).result;
  };
  await ask(1, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "try-app", version: "1" },
  });
  const { isError, content } = await ask(2, "tools/call", {
    name: "list_tests",
    arguments: {},
  });
  if (isError) throw new Error(content[0].text);
  const exit = once(server, "exit");
  server.stdin.end();
  await exit;
  console.log(`the MCP server of the app answered: ${command}`);
}
