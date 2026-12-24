import { execFileSync } from "node:child_process";
import { chmod, copyFile, cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

const triples = {
  "win32-x64": "x86_64-pc-windows-msvc",
  "win32-arm64": "aarch64-pc-windows-msvc",
  "darwin-x64": "x86_64-apple-darwin",
  "darwin-arm64": "aarch64-apple-darwin",
  "linux-x64": "x86_64-unknown-linux-gnu",
  "linux-arm64": "aarch64-unknown-linux-gnu",
};

const app = join(import.meta.dirname, "..");
const target = join(app, "src-tauri/target/engine");
const triple = triples[`${process.platform}-${process.arch}`];
if (triple === undefined) {
  throw new Error(`no app for ${process.platform} ${process.arch}`);
}

const extension = process.platform === "win32" ? ".exe" : "";
const node = join(target, `probevia-node-${triple}${extension}`);

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await copyFile(process.execPath, node);
await chmod(node, 0o755);
await cp(join(app, "../engine-host/dist"), join(target, "files"), {
  recursive: true,
});

if (process.platform === "darwin") {
  const identity = process.env.APPLE_SIGNING_IDENTITY || "-";
  const time = identity === "-" ? "--timestamp=none" : "--timestamp";
  execFileSync(
    "codesign",
    [
      ...["--force", "--options", "runtime", time, "--sign", identity],
      join(target, "files/node_modules/ffmpeg-static/ffmpeg"),
    ],
    { stdio: "inherit" },
  );
}
