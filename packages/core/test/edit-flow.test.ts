import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  deleteFlow,
  type EditedFlow,
  editFlow,
  parseFlow,
  saveFlow,
  setKeepSession,
  versionOf,
  writeNewFlow,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const login = `# ใช้กับทุก test
name: เข้าสู่ระบบ
params:
  email: qa@example.com # ค่าเริ่มต้น
  password:
steps:
  # หน้า login
  - goto: /login
  - type: { into: { label: "อีเมล" }, text: "\${email}" }
  - click: { role: button, name: "เข้าสู่ระบบ" } # ปุ่มใหญ่
`;

const flowIn = (text: string): EditedFlow => {
  const { flow } = parseFlow("login.flow.yaml", text);
  return {
    name: flow.name,
    params: flow.params ?? {},
    steps: flow.steps.map((step, from) => ({ step, from })),
  };
};

const edit = (text: string, change: Partial<EditedFlow>) =>
  editFlow("login.flow.yaml", text, { ...flowIn(text), ...change });

describe("editing reusable steps", () => {
  it("changes only the lines that were edited", () => {
    const { steps } = flowIn(login);
    expect(edit(login, {})).toBe(login);
    expect(edit(login, { name: "Login" })).toBe(
      login.replace("name: เข้าสู่ระบบ\n", "name: Login\n"),
    );
    expect(
      edit(login, { params: { email: "new@example.com", password: null } }),
    ).toBe(login.replace("qa@example.com", "new@example.com"));
    expect(
      edit(login, {
        steps: [{ step: { goto: "/signin" }, from: 0 }, ...steps.slice(1)],
      }),
    ).toBe(login.replace("goto: /login", "goto: /signin"));
  });

  it("adds and removes the values that a test sends", () => {
    const plain = "name: a\nsteps:\n  - goto: /\n";
    const added = edit(plain, { params: { user: null, city: "กรุงเทพ" } });
    expect(added).toBe(
      "name: a\nparams:\n  user:\n  city: กรุงเทพ\nsteps:\n  - goto: /\n",
    );
    expect(edit(added, { params: {} })).toBe(plain);
    const { params } = parseFlow(
      "a",
      edit(login, { params: { password: null, code: 1 } }),
    ).flow;
    expect(params).toEqual({ password: null, code: 1 });
  });

  it("keeps Windows line endings", () => {
    const windows = login.replaceAll("\n", "\r\n");
    expect(edit(windows, { name: "Login" })).toBe(
      windows.replace("name: เข้าสู่ระบบ", "name: Login"),
    );
  });

  it("refuses a file that it cannot write faithfully", () => {
    const shared =
      "name: &n a\nsteps:\n  - goto: *n\n  - click: { text: *n }\n";
    expect(() => edit(shared, { name: "b" })).toThrow("แก้ในไฟล์แทน");
  });
});

describe("saving reusable steps", () => {
  const path = "flows/login.flow.yaml";

  it("puts back an earlier file letter by letter", async () => {
    const dir = await project({ [path]: login });
    const before = flowIn(login);
    const shorter = { ...before, steps: before.steps.slice(1) };
    const saved = await saveFlow(dir, path, versionOf(login), shorter);
    expect(saved.text).not.toContain("# หน้า login");
    const back = {
      ...before,
      steps: before.steps.map(({ step }) => ({ step })),
    };
    const again = await saveFlow(dir, path, saved.version, back, login);
    expect(again).toEqual({ text: login, version: versionOf(login) });
    expect(await readFile(join(dir, path), "utf8")).toBe(login);
  });

  it("does not use an earlier file that says something else", async () => {
    const dir = await project({ [path]: login });
    const wanted = { ...flowIn(login), name: "ใหม่" };
    for (const earlier of [login, "not a flow"]) {
      const { text } = await saveFlow(
        dir,
        path,
        versionOf(await readFile(join(dir, path), "utf8")),
        wanted,
        earlier,
      );
      expect(parseFlow(path, text).flow.name).toBe("ใหม่");
    }
  });

  it("refuses files outside flows/ and files that changed", async () => {
    const dir = await project({ [path]: login });
    for (const outside of [
      "../a.flow.yaml",
      "tests/a.flow.yaml",
      "flows/a.yaml",
    ]) {
      const [problem] = await failure(() =>
        saveFlow(dir, outside, "", flowIn(login)),
      );
      expect(problem?.message).toContain("ไม่ใช่ไฟล์ reusable steps");
    }
    await expect(saveFlow(dir, path, "old", flowIn(login))).rejects.toThrow();
  });

  it("turns the kept login on and off", async () => {
    const dir = await project({
      [path]: login,
      "flows/plain.flow.yaml": "name: a\nsteps:\n  - goto: /\n",
    });
    const on = await setKeepSession(dir, path, versionOf(login), true);
    expect(on.text).toBe(
      login.replace("  password:\n", "  password:\nkeepSession: true\n"),
    );
    const same = await setKeepSession(dir, path, on.version, true);
    expect(same).toEqual(on);
    const off = await setKeepSession(dir, path, on.version, false);
    expect(off.text).toContain("keepSession: false\n");
    const plain = "flows/plain.flow.yaml";
    const { text } = await setKeepSession(
      dir,
      plain,
      versionOf("name: a\nsteps:\n  - goto: /\n"),
      true,
    );
    expect(text).toBe("name: a\nkeepSession: true\nsteps:\n  - goto: /\n");
  });

  it("writes new files without replacing the ones there", async () => {
    const dir = await project();
    const steps = [{ goto: "/" }];
    const first = await writeNewFlow(dir, { name: "ล้างตะกร้า", steps });
    const second = await writeNewFlow(dir, {
      name: "ล้างตะกร้า",
      params: { user: null },
      keepSession: true,
      steps,
    });
    expect(first).toBe(join(dir, "flows/ล้างตะกร้า.flow.yaml"));
    expect(second).toBe(join(dir, "flows/ล้างตะกร้า-2.flow.yaml"));
    expect(await readFile(first, "utf8")).toBe(
      "name: ล้างตะกร้า\nsteps:\n  - goto: /\n",
    );
    expect(await readFile(second, "utf8")).toBe(
      "name: ล้างตะกร้า\nparams:\n  user:\nkeepSession: true\nsteps:\n  - goto: /\n",
    );
  });
});

describe("deleting reusable steps", () => {
  const plain = "name: a\nsteps:\n  - goto: /\n";
  const config = "version: 1\nname: shop\n";
  const uses = (flow: string) => `name: t\nsteps:\n  - use: ${flow}\n`;

  it("deletes steps that nothing uses", async () => {
    const dir = await project({
      "probevia.config.yaml": config,
      "flows/sub/a.flow.yaml": plain,
      "tests/a.probe.yaml": uses("other"),
    });
    await deleteFlow(dir, "flows/sub/a.flow.yaml");
    await expect(stat(join(dir, "flows/sub/a.flow.yaml"))).rejects.toThrow();
  });

  it.each([
    [{ "tests/a.probe.yaml": uses("a") }, "tests/a.probe.yaml"],
    [{ "flows/b.flow.yaml": uses("a") }, "flows/b.flow.yaml"],
    [{ "tests/a.probe.yaml": "steps: 1\n" }, "อ่านบางไฟล์ไม่ได้"],
    [
      { "probevia.config.yaml": `${config}settings:\n  keepSession: [a]\n` },
      "keepSession",
    ],
  ])("keeps steps that are or may be in use: %o", async (files, reason) => {
    const dir = await project({
      "probevia.config.yaml": config,
      "flows/a.flow.yaml": plain,
      ...files,
    });
    const problems = await failure(() => deleteFlow(dir, "flows/a.flow.yaml"));
    expect(problems.map(({ message }) => message).join()).toContain(reason);
    expect(await readFile(join(dir, "flows/a.flow.yaml"), "utf8")).toBe(plain);
  });
});
