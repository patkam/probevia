import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CommandOutput, StepActions } from "@probevia/schema";
import { expect, it } from "vitest";
import { runShellStep } from "../src/shell-step.js";
import { project } from "./helpers.js";

async function shell(
  action: StepActions["shell"],
  files: Record<string, string> = {},
  timeoutMs = 15_000,
) {
  const root = await project(files);
  const saved: Record<string, string> = {};
  let output: CommandOutput | undefined;
  let error: string | undefined;
  try {
    await runShellStep(action, {
      root,
      env: { PROBE_CHECK: "from env", UNSET: undefined },
      timeoutMs,
      signal: AbortSignal.timeout(timeoutMs),
      recordOutput: (value) => {
        output = value;
      },
      saveValue: (name, value) => {
        saved[name] = value;
      },
    });
  } catch (caught) {
    error = (caught as Error).message;
  }
  return { root, saved, output, error };
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

it("runs a command of the shell and saves what it printed", async () => {
  const { saved, output, error } = await shell(
    { run: "cd inner && node print.mjs", cwd: "scripts", saveAs: "orderId" },
    {
      "scripts/inner/print.mjs":
        'console.log(`\\u001b[32m ${process.env.PROBE_CHECK} ไทย\\u001b[0m`);\nconsole.error("note");\n',
    },
  );
  expect(error).toBeUndefined();
  expect(saved).toEqual({ orderId: "from env ไทย" });
  expect(output).toEqual({
    exitCode: 0,
    stdout: " from env ไทย\n",
    stderr: "note\n",
  });
}, 20_000);

it("keeps Thai text that the shell itself prints", async () => {
  const { saved, error } = await shell({ run: "echo สวัสดี", saveAs: "said" });
  expect(error).toBeUndefined();
  expect(saved).toEqual({ said: "สวัสดี" });
}, 20_000);

it.runIf(process.platform === "win32")(
  "gives cmd the command exactly as written",
  async () => {
    const run = 'echo ไทย "a & b" %PROBE_CHECK%! ^& "%UNSET%" & exit 4';
    const { error, output } = await shell({ run, expectExitCode: 4 });
    expect(error).toBeUndefined();
    expect(output).toEqual({
      exitCode: 4,
      stdout: 'ไทย "a & b" from env! & "%UNSET%" \r\n',
      stderr: "",
    });
  },
  20_000,
);

it("fails on another exit code, with the end of the output", async () => {
  const files = {
    "bad.mjs":
      "for (let line = 1; line <= 12; line += 1) console.error(`line ${line}`);\nprocess.exitCode = 3;\n",
  };
  const { error, output } = await shell({ run: "node bad.mjs" }, files);
  const last = Array.from({ length: 10 }, (_, index) => `line ${index + 3}`);
  expect(error).toBe(
    `คำสั่งจบด้วย exit code 3 แต่คาดว่า exit code 0\n${last.join("\n")}`,
  );
  expect(output).toMatchObject({ exitCode: 3 });
  const expected = { run: "node bad.mjs", expectExitCode: 3 };
  expect((await shell(expected, files)).error).toBeUndefined();
}, 20_000);

it("closes the command and its children when time runs out", async () => {
  const { root, error, output } = await shell(
    { run: "node parent.mjs" },
    {
      "child.mjs": "setInterval(() => {}, 1000);\n",
      "parent.mjs":
        'import { spawn } from "node:child_process";\nimport { writeFileSync } from "node:fs";\nprocess.on("SIGTERM", () => {});\nconst child = spawn(process.execPath, ["child.mjs"], { stdio: "inherit" });\nwriteFileSync("pids.json", JSON.stringify([process.pid, child.pid]));\nconsole.log("started");\nsetInterval(() => {}, 1000);\n',
    },
    3000,
  );
  expect(error).toBe("คำสั่งไม่จบใน 3000 ms จึงถูกปิด\nstarted");
  expect(output).toEqual({ stdout: "started\n", stderr: "" });
  const pids: number[] = JSON.parse(
    await readFile(join(root, "pids.json"), "utf8"),
  );
  expect(pids).toHaveLength(2);
  await expect.poll(() => pids.filter(isAlive), { timeout: 3000 }).toEqual([]);
}, 20_000);

it("explains a folder that is missing and a value that was not printed", async () => {
  const lost = await shell({ run: "node -v", cwd: "nowhere" });
  expect(lost.error).toBe(`ไม่พบโฟลเดอร์ ${join(lost.root, "nowhere")}`);
  const silent = await shell(
    { run: "node warn.mjs", saveAs: "id" },
    { "warn.mjs": 'console.error("warning");\n' },
  );
  expect(silent.error).toBe(
    'คำสั่งไม่ได้พิมพ์ค่าใน stdout จึงเก็บเป็น "id" ไม่ได้\nwarning',
  );
  expect(silent.saved).toEqual({});
}, 20_000);

it.skipIf(process.platform === "win32")(
  "tells which signal ended the command",
  async () => {
    const { error, output } = await shell({ run: "kill -9 $$" });
    expect(error).toBe("คำสั่งถูกปิดด้วย SIGKILL แต่คาดว่า exit code 0");
    expect(output).not.toHaveProperty("exitCode");
  },
);
