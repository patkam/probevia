import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProject } from "@probevia/core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { type Connection, connect, readLog, removeFolder } from "./helpers.js";

let dir: string;
let ai: Connection;
const url = "https://shop.example.com";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "probevia-mcp-"));
  ai = await connect({ project: dir });
});

afterEach(async () => {
  await ai.close();
  await removeFolder(dir);
});

async function filesOf(folder: string) {
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries.filter((entry) => entry.isFile());
  return Object.fromEntries(
    await Promise.all(
      files.map(async ({ parentPath, name }) => {
        const file = join(parentPath, name);
        return [
          file.slice(folder.length),
          await readFile(file, "utf8"),
        ] as const;
      }),
    ),
  );
}

it("creates the same project as probevia init", async () => {
  const environments = { dev: "https://dev.example.com" };
  const targets = [{ name: "web", baseUrl: url }];
  const input = { path: "made/by-ai", name: "ร้าน", targets, environments };
  const { ok, text } = await ai.call("create_project", input);
  expect(ok, text).toBe(true);
  const byHand = join(dir, "by-hand");
  await mkdir(byHand);
  await createProject({ dir: byHand, name: "ร้าน", url, environments });
  expect(await filesOf(join(dir, "made/by-ai"))).toEqual(await filesOf(byHand));
  const again = await ai.call("create_project", input);
  expect(again.ok).toBe(false);
  expect(again.text).toContain("มี project อยู่แล้ว");
});

it("needs a person before the new project can be opened", async () => {
  const targets = [
    { name: "shop", baseUrl: url },
    { name: "admin", baseUrl: "https://admin.example.com" },
  ];
  await ai.call("create_project", { path: ".", name: "ร้าน", targets });
  const config = await readFile(join(dir, "probevia.config.yaml"), "utf8");
  expect(config).toContain("baseUrl: https://admin.example.com");
  for (const [name, input] of [
    ["web_open", { url }],
    ["run_tests", {}],
  ] as const) {
    const { ok, text } = await ai.call(name, input);
    expect(ok).toBe(false);
    expect(text).toContain("ให้คนตรวจ probevia.config.yaml");
  }
});

it("creates projects only in the projects folder", async () => {
  const targets = [{ name: "web", baseUrl: url }];
  for (const path of ["../escape", tmpdir()]) {
    const input = { path, name: "x", targets };
    const { ok, text } = await ai.call("create_project", input);
    expect(ok).toBe(false);
    expect(text).toContain("--projects-dir");
  }
  const twice = { path: "x", name: "x", targets: [...targets, ...targets] };
  expect((await ai.call("create_project", twice)).text).toContain("ซ้ำกัน");
});

it("adds a target without opening it to the AI", async () => {
  const target = { name: "admin", baseUrl: "https://admin.example.com" };
  expect((await ai.call("add_target", target)).text).toContain(
    "create_project",
  );
  const file = join(dir, "probevia.config.yaml");
  const head = "# ของเรา\nversion: 1\nname: x\n";
  await writeFile(file, `${head}targets: { web: { baseUrl: "${url}" } }\n`);
  const { ok, text } = await ai.call("add_target", target);
  expect(ok, text).toBe(true);
  expect(text).toContain('ให้คนเพิ่ม "admin.example.com" ใน mcp.allowlist');
  expect(text).toContain("ต้องระบุ target");
  expect(await readFile(file, "utf8")).toContain("# ของเรา");
  await writeFile(file, `${head}mcp: { allowAddTargets: true }\n`);
  expect((await ai.call("add_target", target)).text).toContain(
    "เปิด admin.example.com ได้แล้ว",
  );
});

it("lists every tool and logs every call, also wrong ones", async () => {
  const { tools } = await ai.client.listTools();
  expect(tools.map(({ name }) => name)).toEqual([
    "web_open",
    "web_snapshot",
    "web_click",
    "web_type",
    "web_press",
    "web_dialog",
    "web_tab",
    "web_read",
    "web_screenshot",
    "web_close",
    "save_test",
    "list_tests",
    "run_tests",
    "get_results",
    "create_project",
    "add_target",
    "mockvia_list_routes",
    "mockvia_override",
    "mockvia_apply_preset",
    "mockvia_reset",
    "mockvia_match",
  ]);
  for (const { description, inputSchema } of tools) {
    expect(description).toBeTruthy();
    expect(inputSchema.type).toBe("object");
  }
  expect((await ai.call("fly")).text).toContain('ไม่มี tool "fly"');
  const wrong = await ai.call("web_open", { address: "/", list: [1, null] });
  expect(wrong.text).toContain("ค่าที่ส่งมาไม่ถูกต้อง");
  await ai.call("add_target", { name: "x".repeat(600), baseUrl: "y" });
  await ai.call("get_results", { runId: "z".repeat(600) });
  const { lines } = await readLog(dir);
  expect(lines).toHaveLength(4);
  expect(lines[0]).toEqual({
    time: expect.stringMatching(/^\d{4}-.*Z$/),
    tool: "fly",
    arguments: {},
    ok: false,
    result: 'ไม่มี tool "fly"',
    durationMs: expect.any(Number),
  });
  expect(lines[1].arguments).toEqual({ address: "/", list: [1, null] });
  expect(lines[3].result.length).toBeLessThanOrEqual(501);
});

it("does nothing while it is turned off", async () => {
  await createProject({ dir, name: "shop", url });
  const config = join(dir, "probevia.config.yaml");
  const text = await readFile(config, "utf8");
  await writeFile(config, `${text}\nmcp: { enabled: false }\n`);
  const off = { ok: false, text: expect.stringContaining("ปิดอยู่") };
  expect(await ai.call("list_tests")).toEqual(off);
  expect(await ai.call("add_target", { name: "a", url })).toEqual(off);
  await writeFile(config, "broken: [");
  expect(await ai.call("list_tests")).toEqual(off);
  await writeFile(config, text);
  expect((await ai.call("list_tests")).ok).toBe(true);
});

it("says when the project folder is missing", async () => {
  const lost = await connect({ project: join(dir, "none") });
  expect((await lost.call("list_tests")).text).toContain("ไม่พบโฟลเดอร์");
  await lost.close();
});
