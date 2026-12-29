import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { startMockvia } from "../../core/test/fake-mockvia.js";

const cli = resolve(import.meta.dirname, "../dist/main.js");

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

it.skipIf(process.platform === "win32").each(["SIGINT", "SIGTERM"] as const)(
  "closes the command of a step when %s stops the run",
  async (signal) => {
    const cwd = await mkdtemp(join(tmpdir(), "probevia-stop-"));
    const pidFile = join(cwd, "pid");
    let run: ChildProcess | undefined;
    try {
      await mkdir(join(cwd, "tests"));
      await writeFile(
        join(cwd, "slow.mjs"),
        'import { writeFileSync } from "node:fs";\nwriteFileSync("pid", String(process.pid));\nsetInterval(() => {}, 1000);\n',
      );
      await writeFile(
        join(cwd, "tests/a.probe.yaml"),
        "name: a\nsteps:\n  - shell: { run: node slow.mjs }\n    timeout: 60s\n",
      );
      run = spawn(process.execPath, [cli, "run"], { cwd });
      const exited = once(run, "exit");
      const readPid = async () =>
        Number(await readFile(pidFile, "utf8").catch(() => "0"));
      await expect.poll(readPid, { timeout: 20_000 }).toBeGreaterThan(0);
      const pid = await readPid();
      expect(isAlive(pid)).toBe(true);
      run.kill(signal);
      expect(await exited).toEqual([signal === "SIGINT" ? 130 : 143, null]);
      await expect.poll(() => isAlive(pid), { timeout: 5000 }).toBe(false);
    } finally {
      run?.kill("SIGKILL");
      await rm(cwd, { recursive: true, force: true });
    }
  },
  40_000,
);

it.skipIf(process.platform === "win32")(
  "gives Mockvia its own answers back when the run is stopped",
  async () => {
    const mockvia = await startMockvia();
    const cwd = await mkdtemp(join(tmpdir(), "probevia-stop-"));
    let run: ChildProcess | undefined;
    try {
      await mkdir(join(cwd, "tests"));
      await writeFile(
        join(cwd, "probevia.config.yaml"),
        `version: 1\nname: x\nmockvia: { url: "${mockvia.url}" }\n`,
      );
      await writeFile(
        join(cwd, "tests/a.probe.yaml"),
        "name: a\nsteps:\n  - mock: { preset: down }\n  - shell: { run: sleep 60 }\n    timeout: 60s\n",
      );
      run = spawn(process.execPath, [cli, "run"], { cwd });
      const exited = once(run, "exit");
      await expect
        .poll(() => mockvia.overrides.size, { timeout: 20_000 })
        .toBe(1);
      run.kill("SIGINT");
      expect(await exited).toEqual([130, null]);
      expect(mockvia.overrides.size).toBe(0);
      expect(mockvia.calls).toContain("POST reset");
    } finally {
      run?.kill("SIGKILL");
      await mockvia.close();
      await rm(cwd, { recursive: true, force: true });
    }
  },
  40_000,
);
