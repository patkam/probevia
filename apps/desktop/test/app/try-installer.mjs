import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [older, newer, signature] = process.argv
  .slice(2)
  .map((path) => resolve(path));
const root = resolve(import.meta.dirname, "../../../..");
const work = await mkdtemp(join(tmpdir(), "probevia-installer-"));
const appData = join(process.env.APPDATA, "dev.probevia.desktop");

function check(what, passed) {
  if (!passed) throw new Error(`failed: ${what}`);
  console.log(`ok: ${what}`);
}

function powershell(command) {
  return execFileSync("powershell", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
  }).trim();
}

function machinePath() {
  return powershell("[Environment]::GetEnvironmentVariable('Path', 'Machine')")
    .split(";")
    .filter(Boolean);
}

function installedApps() {
  const key = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
  return JSON.parse(
    powershell(
      `$found = @(Get-ItemProperty '${key}\\*' | Where-Object DisplayName -eq 'Probevia' | Select-Object PSChildName, DisplayVersion, InstallLocation); ConvertTo-Json -InputObject $found -Compress`,
    ),
  );
}

async function msiexec(action, target) {
  const log = join(work, "msiexec.log");
  const begin = performance.now();
  const { status } = spawnSync(
    "msiexec",
    [action, target, "/qn", "/norestart", "/l*v", log],
    { stdio: "inherit" },
  );
  if (status !== 0) {
    const text = await readFile(log, "utf16le");
    console.error(text.split("\n").slice(-120).join("\n"));
    throw new Error(`msiexec ${action} ended with ${status}`);
  }
  const seconds = ((performance.now() - begin) / 1000).toFixed(1);
  if (action === "/i") {
    check(
      "it does not search every open file of the computer",
      (await readFile(log, "utf16le")).includes(
        "Disabled by MSIRESTARTMANAGERCONTROL property",
      ),
    );
  }
  return seconds;
}

function leaveOpen(folder) {
  const start = (name, ...args) =>
    spawn(join(folder, name), args, { stdio: "ignore" });
  start("probevia-desktop.exe");
  start("probevia-node.exe", "-e", "setInterval(() => {}, 1000)");
}

async function sizeOf(folder) {
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  });
  const sizes = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) => stat(join(entry.parentPath, entry.name))),
  );
  return sizes.reduce((sum, { size }) => sum + size, 0);
}

const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function takePathOfNewTerminal() {
  process.env.PATH = machinePath()
    .filter((folder) => !existsSync(join(folder, "node.exe")))
    .join(";");
  check(
    "this computer has no Node.js in its PATH",
    spawnSync("where", ["node"]).status !== 0,
  );
}

function tryIn(folder, script, ...args) {
  execFileSync(
    process.execPath,
    [
      join(import.meta.dirname, script),
      join(folder, "probevia-desktop.exe"),
      ...args,
    ],
    { stdio: "inherit" },
  );
}

function tryCommand(version, project) {
  const probevia = (...args) =>
    execFileSync("cmd", ["/d", "/c", "probevia", ...args], {
      cwd: work,
      encoding: "utf8",
    });
  check("probevia works in a terminal", probevia("--version").trim() !== "");
  if (version) {
    check(`it is ${version}`, probevia("--version").trim() === version);
  }
  const shop = spawn(process.execPath, [
    join(root, "examples/demo-shop/server.mjs"),
  ]);
  try {
    probevia("init", project, "--url", "http://127.0.0.1:4173", "--yes");
    const printed = execFileSync("cmd", ["/d", "/c", "probevia", "run"], {
      cwd: join(work, project),
      encoding: "utf8",
    });
    console.log(printed);
    check("it used the Edge of Windows", printed.includes("· msedge"));
  } finally {
    shop.kill();
  }
}

async function needsVisualCpp(folder) {
  const programs = ["probevia-desktop.exe", "probevia-node.exe"];
  const texts = await Promise.all(
    programs.map((name) => readFile(join(folder, name), "latin1")),
  );
  return texts.some((text) => /VCRUNTIME140(_1)?\.dll/i.test(text));
}

const manifest = JSON.parse(
  await readFile(join(root, "apps/desktop/package.json"), "utf8"),
);

console.log(`the .msi is ${megabytes((await stat(newer)).size)}`);
console.log(`older version installed in ${await msiexec("/i", older)} s`);
const [before] = installedApps();
takePathOfNewTerminal();
tryIn(before.InstallLocation, "try-app.mjs", "--once");

console.log(`newer version installed in ${await msiexec("/i", newer)} s`);
const after = installedApps();
check("only one Probevia is installed", after.length === 1);
const [{ DisplayVersion, InstallLocation }] = after;
check(
  `${before.DisplayVersion} became ${DisplayVersion}`,
  DisplayVersion === manifest.version &&
    before.DisplayVersion !== DisplayVersion,
);
console.log(`it takes ${megabytes(await sizeOf(InstallLocation))} on disk`);
check(
  "it does not need the Visual C++ runtime",
  !(await needsVisualCpp(InstallLocation)),
);
tryCommand(manifest.version, "smoke");
tryIn(InstallLocation, "try-app.mjs", "--reopen");

leaveOpen(InstallLocation);
await sleep(15_000);
console.log(
  `older version is back in ${await msiexec("/i", older)} s, over an open app`,
);
spawnSync("taskkill", ["/F", "/IM", "probevia-*"], { stdio: "inherit" });
check(
  `it is ${before.DisplayVersion} again`,
  installedApps()[0].DisplayVersion === before.DisplayVersion,
);
tryIn(InstallLocation, "try-update.mjs", newer, signature);
const updated = installedApps();
check("still only one Probevia is installed", updated.length === 1);
check(
  `the app updated itself to ${updated[0].DisplayVersion}`,
  updated[0].DisplayVersion === manifest.version,
);
tryCommand(manifest.version, "smoke-after-update");

const state = JSON.parse(
  await readFile(join(appData, "probevia.json"), "utf8"),
);
const [project] = state.state.projects;
console.log(`uninstalled in ${await msiexec("/x", updated[0].PSChildName)} s`);
check("Windows no longer lists it", installedApps().length === 0);
check("its folder is gone", !existsSync(InstallLocation));
check(
  "the PATH no longer has it",
  !machinePath().some((folder) => folder.startsWith(InstallLocation)),
);
check(
  "the project is still here",
  existsSync(join(project.path, "probevia.config.yaml")),
);
await rm(work, { recursive: true, force: true });
