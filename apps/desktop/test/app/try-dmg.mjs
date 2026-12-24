import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dmg = resolve(process.argv[2]);
const root = resolve(import.meta.dirname, "../../../..");
const work = await mkdtemp(join(tmpdir(), "probevia-dmg-"));
const app = "/Applications/Probevia.app";
const contents = join(app, "Contents");
const node = join(contents, "MacOS/probevia-node");
const cli = join(contents, "Resources/engine/dist/cli.mjs");
const machOStarts = ["cffaedfe", "cafebabe"];

function check(what, passed) {
  if (!passed) throw new Error(`failed: ${what}`);
  console.log(`ok: ${what}`);
}

function read(command, ...args) {
  return execFileSync(command, args, { encoding: "utf8" }).trim();
}

const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function installFromDmg() {
  const drive = join(work, "drive");
  read("hdiutil", "attach", dmg, "-nobrowse", "-mountpoint", drive);
  try {
    const shown = await readdir(drive);
    check(
      "the .dmg shows the app next to Applications",
      shown.includes("Probevia.app") && shown.includes("Applications"),
    );
    await rm(app, { recursive: true, force: true });
    read("ditto", join(drive, "Probevia.app"), app);
  } finally {
    read("hdiutil", "detach", drive);
  }
}

async function isMachO(path) {
  const file = await open(path);
  try {
    const { buffer } = await file.read(Buffer.alloc(4), 0, 4, 0);
    return machOStarts.includes(buffer.toString("hex"));
  } finally {
    await file.close();
  }
}

async function programsInside() {
  const entries = await readdir(contents, {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const answers = await Promise.all(files.map(isMachO));
  return files.filter((_, index) => answers[index]);
}

function signatureOf(path) {
  return spawnSync("codesign", ["-dv", "--entitlements", "-", path], {
    encoding: "utf8",
  });
}

async function checkSignatures() {
  read("codesign", "--verify", "--deep", "--strict", app);
  const programs = await programsInside();
  check(
    `the app has 3 programs: ${programs.join(", ")}`,
    programs.length === 3,
  );
  for (const program of programs) {
    read("codesign", "--verify", "--strict", program);
    const { stderr } = signatureOf(program);
    check(
      `${program} is signed with the hardened runtime`,
      /flags=\S*runtime/.test(stderr),
    );
  }
  check(
    "Node.js in the app may compile JavaScript",
    signatureOf(node).stdout.includes("allow-jit"),
  );
}

function tryCommand() {
  const probevia = (cwd, ...args) =>
    execFileSync(node, [cli, ...args], {
      cwd,
      encoding: "utf8",
      env: { HOME: process.env.HOME, PATH: "/usr/bin:/bin:/usr/sbin:/sbin" },
    });
  const shop = spawn(process.execPath, [
    join(root, "examples/demo-shop/server.mjs"),
  ]);
  return (async () => {
    const project = join(work, "smoke");
    probevia(work, "init", "smoke", "--url", "http://127.0.0.1:4173", "--yes");
    const config = join(project, "probevia.config.yaml");
    const text = await readFile(config, "utf8");
    check("the new project has settings", /^settings:\n/m.test(text));
    await writeFile(
      config,
      text.replace(
        /^settings:\n/m,
        "settings:\n  capture: { video: always }\n",
      ),
    );
    const printed = probevia(project, "run");
    console.log(printed);
    check("it used the Chrome of this Mac", printed.includes("· chrome"));
    const results = await readdir(join(project, "probevia-results"), {
      recursive: true,
    });
    check(
      "ffmpeg in the app made the video",
      results.some((name) => name.endsWith(".mp4")),
    );
  })().finally(() => shop.kill());
}

const manifest = JSON.parse(
  await readFile(join(root, "apps/desktop/package.json"), "utf8"),
);

console.log(`the .dmg is ${megabytes((await stat(dmg)).size)}`);
await installFromDmg();
const kilobytes = Number(read("du", "-sk", app).split(/\s/)[0]);
console.log(`it takes ${megabytes(kilobytes * 1024)} on disk`);
const info = join(contents, "Info.plist");
const infoOf = (key) => read("plutil", "-extract", key, "raw", info);
check(
  `it is ${manifest.version}`,
  infoOf("CFBundleShortVersionString") === manifest.version,
);
check("it asks for macOS 14", infoOf("LSMinimumSystemVersion") === "14.0");
await checkSignatures();
await tryCommand();
execFileSync(
  process.execPath,
  [
    join(import.meta.dirname, "try-app.mjs"),
    join(contents, "MacOS/probevia-desktop"),
  ],
  { stdio: "inherit" },
);
await rm(app, { recursive: true, force: true });
await rm(work, { recursive: true, force: true });
