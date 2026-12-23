import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  addTarget,
  createProject,
  loadProject,
  prepareRun,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const base = `# ร้านของเรา
version: 1
name: shop
targets:
  # หน้าร้าน
  web:
    baseUrl: https://shop.example.com # จริง
environments:
  dev: {}
  staging:
    targets: { web: { baseUrl: "https://staging.example.com" } }
defaultEnv: dev
`;

async function add(config: string, name = "admin") {
  const dir = await project({ "probevia.config.yaml": config });
  const file = join(dir, "probevia.config.yaml");
  const baseUrl = "https://admin.example.com/login";
  const result = await addTarget({ file, name, baseUrl, processEnv: {} });
  const { config: loaded } = await loadProject({ cwd: dir });
  return { result, loaded, text: await readFile(file, "utf8") };
}

it("keeps comments and does not let the new site in by itself", async () => {
  const { result, loaded, text } = await add(base);
  expect(result).toEqual({ allowed: false, host: "admin.example.com" });
  for (const comment of ["# ร้านของเรา", "# หน้าร้าน", "# จริง"]) {
    expect(text).toContain(comment);
  }
  expect(loaded.targets.admin?.baseUrl).toBe("https://admin.example.com/login");
  expect(loaded.allowlist).toEqual(["shop.example.com", "staging.example.com"]);
});

it("lets the new site in when the config says so", async () => {
  const flag = "mcp: { allowAddTargets: true }\n";
  const withDefault = await add(base + flag);
  expect(withDefault.result.allowed).toBe(true);
  expect(withDefault.text).toContain(flag.trim());
  expect(withDefault.loaded.allowlist).toContain("admin.example.com");
  const listed = await add(`${base}mcp:
  allowAddTargets: true
  allowlist:
    - shop.example.com # ร้าน
`);
  expect(listed.loaded.allowlist).toEqual([
    "shop.example.com",
    "admin.example.com",
  ]);
  expect(listed.text).toContain("# ร้าน");
});

it("leaves a written allowlist alone", async () => {
  const closed = await add(`${base}mcp: { allowlist: [shop.example.com] }\n`);
  expect(closed.result.allowed).toBe(false);
  expect(closed.loaded.allowlist).toEqual(["shop.example.com"]);
  const known = await add(`${base}mcp: { allowlist: [admin.example.com] }\n`);
  expect(known.result.allowed).toBe(true);
});

it("adds the first target of a project without environments", async () => {
  const { loaded } = await add("version: 1\nname: empty\n");
  expect(Object.keys(loaded.targets)).toEqual(["admin"]);
  expect(loaded.allowlist).toEqual([]);
});

it("refuses a known name and a bad address", async () => {
  const [known] = await failure(() => add(base, "web"));
  expect(known?.message).toBe('มีเว็บเป้าหมาย "web" อยู่แล้ว');
  const [bad] = await failure(() =>
    addTarget({ file: "none", name: "x", baseUrl: "ftp://x" }),
  );
  expect(bad?.message).toContain("ไม่ใช่ URL");
});

it("names the first target of a new project", async () => {
  const dir = await project();
  const url = "https://shop.example.com";
  await createProject({ dir, name: "shop", url, targetName: "ร้าน: หลัก" });
  const { tests, project: loaded } = await prepareRun({ cwd: dir });
  expect(Object.keys(loaded.config.targets)).toEqual(["ร้าน: หลัก"]);
  expect(tests[0]?.baseUrl).toBe(url);
});
