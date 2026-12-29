import { spawn, spawnSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { createInterface } from "node:readline";

const root = resolve(import.meta.dirname, "..");
const content = join(root, "apps/docs/content/docs");
const cli = join(root, "packages/cli/dist/main.js");
const onWindows = process.platform === "win32";
const answerTimeoutMs = 30_000;

const work = await mkdtemp(join(tmpdir(), "probevia-docs-"));
const bin = join(work, "bin");
await mkdir(bin);
if (onWindows) {
  await writeFile(
    join(bin, "probevia.cmd"),
    `@"${process.execPath}" "${cli}" %*\r\n`,
  );
} else {
  const shim = join(bin, "probevia");
  await writeFile(
    shim,
    `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`,
  );
  await chmod(shim, 0o755);
}
const env = { ...process.env };
const pathName =
  Object.keys(env).find((name) => name.toLowerCase() === "path") ?? "PATH";
env[pathName] = [bin, env[pathName]].join(delimiter);

async function readCommands(language) {
  const blocks = [];
  const inline = [];
  for (const file of (await readdir(join(content, language))).sort()) {
    const text = (
      await readFile(join(content, language, file), "utf8")
    ).replace(/\r\n/g, "\n");
    for (const [, block] of text.matchAll(/^```sh\n([\s\S]*?)^```$/gm)) {
      blocks.push(...block.trim().split("\n"));
    }
    for (const [, command] of text.matchAll(/`(probevia [a-z][^`]*)`/g)) {
      inline.push(command);
    }
  }
  const isCli = (line) => line.startsWith("probevia ");
  const isServer = (line) => line.startsWith("probevia mcp");
  return {
    cli: [...new Set([...blocks.filter(isCli), ...inline])].filter(
      (line) => !isServer(line),
    ),
    servers: blocks
      .filter((line) => / mcp add /.test(line))
      .map((line) =>
        line
          .replace(/^\w+ mcp add (--scope user )?probevia /, "")
          .replace("-- ", ""),
      ),
    other: blocks.filter((line) => !isCli(line) && !/ mcp add /.test(line)),
  };
}

async function countTools(command, project) {
  const line = command.replace(/--project \S+$/, `--project "${project}"`);
  const server = spawn(line, { shell: true, env, cwd: work });
  let failure = "";
  server.stderr.on("data", (chunk) => {
    failure += chunk;
  });
  const send = (message) =>
    server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  send({
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "docs", version: "1" },
    },
  });
  const timer = setTimeout(() => server.stdin.end(), answerTimeoutMs);
  try {
    for await (const text of createInterface({ input: server.stdout })) {
      const { id, result } = JSON.parse(text);
      if (id === 1) {
        send({ method: "notifications/initialized" });
        send({ id: 2, method: "tools/list" });
      }
      if (id === 2) return result.tools.length;
    }
    throw new Error(failure || "MCP server ไม่ตอบ");
  } finally {
    clearTimeout(timer);
    server.stdin.end();
  }
}

const problems = [];
for (const language of await readdir(content)) {
  const commands = await readCommands(language);
  let cwd = join(work, language);
  await mkdir(cwd);
  for (const line of commands.cli) {
    console.log(`\n[${language}] ${line}`);
    const run = () =>
      spawnSync(line, { shell: true, env, cwd, stdio: "inherit" }).status;
    let status = run();
    if (status !== 0 && line.endsWith(" --browser all")) {
      // Firefox on the Windows runner sometimes stops answering
      console.log(`\n[${language}] อีกครั้ง รอบแรกจบด้วย ${status}: ${line}`);
      status = run();
    }
    if (status !== 0) problems.push(`[${language}] ${line} จบด้วย ${status}`);
    const [, created] = /^probevia init (\S+)/.exec(line) ?? [];
    if (created) cwd = join(cwd, created);
  }
  const servers = commands.servers.filter(
    (line) => line.startsWith("cmd ") === onWindows,
  );
  if (commands.cli.length < 5 || servers.length < 3) {
    problems.push(`[${language}] หาคำสั่งในคู่มือไม่ครบ`);
  }
  for (const line of servers) {
    try {
      const tools = await countTools(line, cwd);
      console.log(`\n[${language}] ${line}: ${tools} tools`);
      if (tools !== 21)
        problems.push(`[${language}] คู่มือบอก 21 tools แต่มี ${tools}`);
    } catch (error) {
      problems.push(`[${language}] ${line}: ${error.message}`);
    }
  }
  for (const line of commands.other) {
    console.log(`\n[${language}] ข้าม ${line}`);
  }
}

await rm(work, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
for (const problem of problems) console.error(problem);
process.exitCode = problems.length > 0 ? 1 : 0;
