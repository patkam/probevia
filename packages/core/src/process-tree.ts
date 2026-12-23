import { spawnSync } from "node:child_process";

export type StopSignal = "SIGTERM" | "SIGKILL";

const isWindows = process.platform === "win32";

function signalGroup(pid: number, signal: StopSignal): void {
  try {
    process.kill(-pid, signal);
  } catch {
    return;
  }
}

function killWindowsTree(pid: number): void {
  spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
    stdio: "ignore",
    windowsHide: true,
  });
}

export const ownProcessGroup = !isWindows;

export const stopTree: (pid: number, signal: StopSignal) => void = isWindows
  ? killWindowsTree
  : signalGroup;
