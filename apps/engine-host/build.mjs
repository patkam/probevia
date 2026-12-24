import { cp, mkdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const root = import.meta.dirname;
const out = join(root, "dist");
const bundle = join(out, "dist");
const { resolve } = createRequire(import.meta.url);
const packages = join(root, "../../packages");
const separate = ["playwright-core", "ffmpeg-static"];

await rm(out, { recursive: true, force: true });
await mkdir(bundle, { recursive: true });
await build({
  entryPoints: {
    main: join(root, "src/main.ts"),
    cli: join(packages, "cli/src/main.ts"),
  },
  outdir: bundle,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: separate,
  banner: {
    js: 'import { createRequire as createNodeRequire } from "node:module"; const require = createNodeRequire(import.meta.url);',
  },
});
for (const name of ["templates", "migrations"]) {
  await cp(join(packages, "core", name), join(out, name), { recursive: true });
}
await cp(
  join(packages, "reporter/dist/report.html"),
  join(bundle, "report.html"),
);
for (const name of separate) {
  const folder = dirname(resolve(`${name}/package.json`));
  await cp(folder, join(out, "node_modules", name), {
    recursive: true,
    dereference: true,
    filter: (path) => !path.slice(folder.length).includes("node_modules"),
  });
}
