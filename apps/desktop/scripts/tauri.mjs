import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const root = join(import.meta.dirname, "../../..");
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);

function run(script, scriptArgs, cwd) {
  const { status } = spawnSync(process.execPath, [script, ...scriptArgs], {
    cwd,
    stdio: "inherit",
  });
  if (status !== 0) process.exit(status ?? 1);
}

if (["dev", "build"].includes(args[0])) {
  const turbo = createRequire(join(root, "package.json")).resolve(
    "turbo/package.json",
  );
  run(
    join(dirname(turbo), "bin/turbo"),
    ["run", "build", "--filter=@probevia/engine-host"],
    root,
  );
  run(join(import.meta.dirname, "prepare-engine.mjs"), [], root);
}
run(
  require.resolve("@tauri-apps/cli/tauri.js"),
  args,
  join(import.meta.dirname, ".."),
);
