import { once } from "node:events";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import type { CommandOutput, StepActions } from "@probevia/schema";
import { execa } from "execa";
import { onExit } from "signal-exit";
import { ownProcessGroup, stopTree } from "./process-tree.js";
import type { EnvironmentVariables } from "./variables.js";

export interface ShellContext {
  root: string;
  env: EnvironmentVariables;
  signal: AbortSignal;
  timeoutMs: number;
  recordOutput(output: CommandOutput): void;
  saveValue(name: string, value: string): void;
}

const shell = process.platform === "darwin" ? "/bin/zsh" : true;
const isWindows = process.platform === "win32";
const runInUtf8Cmd =
  '>nul chcp 65001 & %ComSpec% /d /v:on /s /c "%ComSpec% /d /v:off /s /c "!PROBEVIA_SHELL_RUN!""';
const politeStopMs = 2000;
const lastOutputMs = 500;
const quotedLines = 10;

function collect(stream: Readable): () => string {
  const chunks: Buffer[] = [];
  stream.on("data", (chunk: Buffer) => chunks.push(chunk));
  return () => stripVTControlCharacters(Buffer.concat(chunks).toString());
}

function withOutput(problem: string, output: CommandOutput): string {
  const text = output.stderr.trim() || output.stdout.trim();
  const lines = text.split("\n").slice(-quotedLines);
  return [problem, ...lines].join("\n").trimEnd();
}

async function checkFolder(folder: string): Promise<void> {
  const found = await stat(folder).catch(() => undefined);
  if (!found?.isDirectory()) throw new Error(`ไม่พบโฟลเดอร์ ${folder}`);
}

export async function runShellStep(
  { run, cwd = ".", expectExitCode = 0, saveAs }: StepActions["shell"],
  context: ShellContext,
): Promise<void> {
  const { root, env, signal, timeoutMs, recordOutput, saveValue } = context;
  const folder = resolve(root, cwd);
  await checkFolder(folder);
  const command = execa(isWindows ? runInUtf8Cmd : run, {
    shell,
    cwd: folder,
    env: isWindows ? { ...env, PROBEVIA_SHELL_RUN: run } : { ...env },
    stdin: "ignore",
    buffer: false,
    reject: false,
    cleanup: false,
    detached: ownProcessGroup,
    windowsHide: true,
  });
  const { pid } = command;
  if (pid === undefined) {
    const { originalMessage } = await command;
    throw new Error(`เปิดคำสั่งไม่ได้: ${originalMessage}`);
  }
  const stdout = collect(command.stdout);
  const stderr = collect(command.stderr);
  const forget = onExit(() => stopTree(pid, "SIGKILL"));
  const waiting = new AbortController();
  const expired = once(signal, "abort", { signal: waiting.signal }).then(
    () => undefined,
    () => undefined,
  );
  try {
    const result = await Promise.race([command, expired]);
    if (!result) {
      stopTree(pid, "SIGTERM");
      await Promise.race([command, sleep(politeStopMs)]);
      stopTree(pid, "SIGKILL");
      await Promise.race([command, sleep(lastOutputMs)]);
    }
    const output: CommandOutput = {
      ...(result?.exitCode === undefined ? {} : { exitCode: result.exitCode }),
      stdout: stdout(),
      stderr: stderr(),
    };
    recordOutput(output);
    if (!result) {
      const problem = `คำสั่งไม่จบใน ${timeoutMs} ms จึงถูกปิด`;
      throw new Error(withOutput(problem, output));
    }
    if (result.exitCode !== expectExitCode) {
      const ended =
        result.exitCode === undefined
          ? `ถูกปิดด้วย ${result.signal}`
          : `จบด้วย exit code ${result.exitCode}`;
      const problem = `คำสั่ง${ended} แต่คาดว่า exit code ${expectExitCode}`;
      throw new Error(withOutput(problem, output));
    }
    if (saveAs === undefined) return;
    const value = output.stdout.trim();
    if (value === "") {
      const problem = `คำสั่งไม่ได้พิมพ์ค่าใน stdout จึงเก็บเป็น "${saveAs}" ไม่ได้`;
      throw new Error(withOutput(problem, output));
    }
    saveValue(saveAs, value);
  } finally {
    waiting.abort();
    forget();
    if (ownProcessGroup) stopTree(pid, "SIGKILL");
  }
}
