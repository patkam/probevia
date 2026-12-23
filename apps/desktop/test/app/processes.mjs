import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const isWindows = process.platform === "win32";

export function listProcesses() {
  if (isWindows) {
    const command =
      "Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, @{ Name = 'Started'; Expression = { if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 } } } | ConvertTo-Json -Compress";
    const text = execFileSync(
      "powershell",
      ["-NoProfile", "-Command", command],
      {
        encoding: "utf8",
        maxBuffer: 1 << 24,
      },
    );
    return JSON.parse(text).map((item) => ({
      pid: item.ProcessId,
      parent: item.ParentProcessId,
      name: item.Name,
      started: item.Started,
    }));
  }
  const text = execFileSync("ps", ["-A", "-o", "pid=,ppid=,comm="], {
    encoding: "utf8",
  });
  return text
    .trim()
    .split("\n")
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/))
    .map(([, pid, parent, name]) => ({
      pid: Number(pid),
      parent: Number(parent),
      name: name.split("/").at(-1),
    }));
}

export function descendantsOf(pid, processes = listProcesses()) {
  const { started = 0 } = processes.find((item) => item.pid === pid) ?? {};
  const isYounger = (item) => (item.started ?? started) >= started;
  return processes
    .filter((item) => item.parent === pid && item.pid !== pid)
    .filter(isYounger)
    .flatMap((item) => [item, ...descendantsOf(item.pid, processes)]);
}

export async function waitFor(what, check, timeoutMs = 30_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(250);
  }
}

export async function waitUntilGone(family) {
  const isLeft = (processes) =>
    family.filter(({ pid, name }) =>
      processes.some((item) => item.pid === pid && item.name === name),
    );
  let left = family;
  await waitFor(
    "every process to end",
    () => {
      left = isLeft(listProcesses());
      return left.length === 0;
    },
    20_000,
  ).catch(() => {
    throw new Error(`still running: ${JSON.stringify(left)}`);
  });
}

export function closeWindow(pid) {
  if (isWindows) {
    execFileSync("taskkill", ["/PID", String(pid)]);
  } else if (process.platform === "darwin") {
    execFileSync("osascript", ["-e", 'quit app id "dev.probevia.desktop"']);
  } else process.kill(pid, "SIGTERM");
}
