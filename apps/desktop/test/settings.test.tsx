// @vitest-environment jsdom
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { loadProject } from "@probevia/core";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  button,
  fakeDriver,
  folder,
  nav,
  openApp,
  pick,
  shop,
  typeInto,
} from "./open-app.js";

const label = <Field extends HTMLElement>(name: string | RegExp) =>
  screen.findByLabelText<Field>(name);

async function openSettings(path: string) {
  const app = await openApp({ projects: [path] });
  await screen.findByRole("table");
  await app.user.click(nav("ตั้งค่า"));
  await screen.findByRole("heading", { name: "เว็บเป้าหมาย" });
  return app;
}

it("saves settings that probevia run then uses", async () => {
  const path = await shop();
  const file = join(path, "probevia.config.yaml");
  await writeFile(file, `# ของทีม\n${await readFile(file, "utf8")}`);
  const { user } = await openSettings(path);
  const { config: before } = await loadProject({ cwd: path });
  expect(before.settings.retries).toBe(0);

  const retries = await label("รันซ้ำเมื่อพัง");
  await typeInto(user, retries, "-1");
  await screen.findByText("ต้องเป็นเลขจำนวนเต็มตั้งแต่ 0");
  await typeInto(user, retries, "2");
  const timeout = await label("เวลารอสูงสุดต่อ step");
  await typeInto(user, timeout, "10");
  await screen.findByText("ต้องเป็นแบบ 500ms, 10s หรือ 1m");
  await typeInto(user, timeout, "3s");
  await pick(user, "เบราว์เซอร์", "Firefox");
  await typeInto(
    user,
    await label("URL ของ web (dev)"),
    "https://a.example.com",
  );
  await user.type(await label("ชื่อตัวแปรใหม่ของ dev"), "1x");
  await user.type(await label("ค่าของตัวแปรใหม่ของ dev"), " qa {Enter}");
  await screen.findByText(/ห้ามขึ้นต้นด้วยตัวเลข/);
  await typeInto(user, await label("ชื่อตัวแปรใหม่ของ dev"), "user");
  await typeInto(user, await label("ค่าของ user ใน dev"), "qa2");

  await waitFor(async () => {
    const { config } = await loadProject({ cwd: path, envName: "dev" });
    expect(config).toMatchObject({
      settings: { retries: 2, timeout: "3s", browser: "firefox" },
      targets: { web: { baseUrl: "https://a.example.com" } },
      variables: { user: "qa2" },
    });
  });
  expect(await readFile(file, "utf8")).toContain("# ของทีม");
  await user.click(await button("เอา user ออก"));
  await waitFor(() =>
    expect(screen.queryByLabelText("ค่าของ user ใน dev")).toBeNull(),
  );
});

it("adds, chooses and deletes environments and websites", async () => {
  const path = await shop();
  const { user } = await openSettings(path);
  const newName = await label("ชื่อ environment ใหม่");
  await user.type(newName, "dev{Enter}");
  await screen.findByText("มีชื่อนี้แล้ว");
  await typeInto(user, newName, "uat");
  await user.click(await button("staging"));
  await user.click(await button("uat"));
  const uat = await screen.findByRole("region", { name: "uat" });
  const url = within(uat).getByLabelText("URL ของ web (uat)");
  expect(url.getAttribute("placeholder")).toContain("https://shop.example.com");
  await typeInto(user, url, "https://uat.example.com");
  await waitFor(async () =>
    expect(
      (await loadProject({ cwd: path, envName: "uat" })).config.targets.web,
    ).toEqual({ baseUrl: "https://uat.example.com" }),
  );
  await typeInto(user, url, " ");
  await user.click(within(uat).getByRole("button", { name: "ใช้เป็นค่าเริ่มต้น" }));
  await within(uat).findByText("ค่าเริ่มต้น");
  await user.click(await button("ลบ uat"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("ลบ uat"));
  await user.click(await button("ลบ environment"));
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "uat" })).toBeNull(),
  );
  await user.type(await label("ชื่อเว็บ"), "admin");
  await user.type(await label("URL ของ"), "https://admin.example.com{Enter}");
  await label("URL ของ admin");
  await user.click(await button("เอา admin ออก"));
  await waitFor(() =>
    expect(screen.queryByLabelText("URL ของ admin")).toBeNull(),
  );
  const { config } = await loadProject({ cwd: path });
  expect(config.envName).toBe("dev");
});

it("never shows or saves a secret", async () => {
  const path = await shop({
    ".env": "QA_PASSWORD=very-secret",
    ".env.staging": "QA_TOKEN=also-secret",
    "tests/a.probe.yaml":
      "name: a\nsteps:\n  - type: { into: { label: x }, text: '${env.QA_PASSWORD}${env.QA_TOKEN}${env.QA_USER}' }\n",
  });
  const { user } = await openSettings(path);
  const own = await label("ค่าของ env.QA_TOKEN ใน dev");
  expect(own.getAttribute("placeholder")).toBe("ยังไม่ได้ใส่ค่า");
  await user.click(await button("ทุก environment"));
  const secrets = (await screen.findByText("QA_PASSWORD")).closest("ul");
  const rows = within(secrets as HTMLElement).getAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual([
    "QA_PASSWORDใส่ค่าแล้วเปลี่ยนค่า",
    "QA_TOKENยังไม่ได้ใส่ค่าใน devใส่ค่า",
    "QA_USERยังไม่ได้ใส่ค่าใน dev, stagingใส่ค่า",
  ]);
  await user.click(await button("staging"));
  const kept = await label("ค่าของ env.QA_TOKEN ใน staging");
  expect(kept.getAttribute("placeholder")).toContain("พิมพ์เพื่อเปลี่ยน");
  const shared = await label("ค่าของ env.QA_PASSWORD ใน staging");
  expect(shared.getAttribute("placeholder")).toContain("ทุก environment");
  await user.type(shared, "for-staging{Enter}");
  await waitFor(async () =>
    expect(await readFile(join(path, ".env.staging"), "utf8")).toContain(
      "QA_PASSWORD='for-staging'",
    ),
  );
  expect(await readFile(join(path, ".env"), "utf8")).toBe(
    "QA_PASSWORD=very-secret",
  );
  await waitFor(() =>
    expect(document.body.innerHTML).not.toMatch(
      /very-secret|also-secret|for-staging/,
    ),
  );
});

it("hides a variable in .env and lets tests use it by the same name", async () => {
  const path = await shop();
  const { user } = await openSettings(path);
  const config = () => readFile(join(path, "probevia.config.yaml"), "utf8");
  const readValue = async (name: string) =>
    (await loadProject({ cwd: path, envName: "dev" })).config.variables[name];
  const newName = await label("ชื่อตัวแปรใหม่ของ dev");
  const tick = await label<HTMLInputElement>("ตัวแปรใหม่ของ dev เป็นค่าลับ");
  await user.type(newName, "password");
  expect(tick).toMatchObject({ checked: true, disabled: true });
  const newValue = await label<HTMLInputElement>("ค่าของตัวแปรใหม่ของ dev");
  expect(newValue.type).toBe("password");
  await user.type(newValue, "hunter22{Enter}");
  const password = await label("ค่าของ password ใน dev");
  expect(password.getAttribute("placeholder")).toContain("พิมพ์เพื่อเปลี่ยน");
  expect(await config()).not.toContain("hunter22");
  expect(await readValue("password")).toBe("hunter22");
  await waitFor(() => expect(document.activeElement).toBe(newName));

  await user.type(password, "x{Escape}hunter33{Enter}");
  await waitFor(async () =>
    expect(await readValue("password")).toBe("hunter33"),
  );

  await user.type(newName, "pin");
  await user.type(newValue, "4321");
  await user.click(await screen.findByRole("heading", { name: "Environment" }));
  const pinTick = await label<HTMLInputElement>("pin ใน dev เป็นค่าลับ");
  expect(await config()).toContain("4321");
  await user.click(pinTick);
  await waitFor(async () => expect(await config()).not.toContain("4321"));
  expect(await readValue("pin")).toBe("4321");
  await waitFor(() =>
    expect(screen.getByLabelText("pin ใน dev เป็นค่าลับ")).toMatchObject({
      checked: true,
    }),
  );

  await user.click(await label("pin ใน dev เป็นค่าลับ"));
  await user.click(await button("ยกเลิก"));
  await user.click(await label("pin ใน dev เป็นค่าลับ"));
  await user.click(await button("เลิกซ่อนค่า"));
  await waitFor(async () => expect(await readValue("pin")).toBe(""));
  expect(document.body.innerHTML).not.toMatch(/hunter|4321/);

  await user.type(newName, "later");
  await user.click(tick);
  await user.click(await button("เพิ่มตัวแปร"));
  const later = await label("ค่าของ later ใน dev");
  expect(later.getAttribute("placeholder")).toBe("ยังไม่ได้ใส่ค่า");
});

it("does not offer to change a secret that this computer sets", async () => {
  const path = await shop({
    "tests/a.probe.yaml":
      "name: a\nsteps:\n  - goto: https://example.com/${env.QA_USER}\n",
  });
  const { user } = await openApp({
    projects: [path],
    processEnv: { QA_USER: "me" },
  });
  await user.click(nav("ตั้งค่า"));
  const field = await label("ค่าของ env.QA_USER ใน dev");
  expect(field).toMatchObject({ disabled: true });
  expect(field.getAttribute("placeholder")).toContain("ของเครื่องนี้");
});

it("copies an environment under a new name", async () => {
  const path = await shop({ ".env.dev": "QA_TOKEN=very-secret\n" });
  const { user } = await openSettings(path);
  await user.click(await button("ทำสำเนา dev"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("ทำสำเนา dev"));
  const name = await label<HTMLInputElement>("ชื่อของสำเนา");
  expect(name.value).toBe("dev-copy");
  await typeInto(user, name, "staging");
  await screen.findByText("มีชื่อนี้แล้ว");
  await user.clear(name);
  await user.type(name, "dev-copy");
  await user.click(await button("สร้างสำเนา"));
  await screen.findByRole("region", { name: "dev-copy" });
  expect(await readFile(join(path, ".env.dev-copy"), "utf8")).toBe(
    "QA_TOKEN=very-secret\n",
  );
  await user.click(await button(/^dev.*ค่าเริ่มต้น$/));
  await user.click(await button("ทำสำเนา dev"));
  expect((await label<HTMLInputElement>("ชื่อของสำเนา")).value).toBe(
    "dev-copy-2",
  );
});

it("shows changes made to the config outside the app", async () => {
  const path = await folder({
    "probevia.config.yaml": "version: 1\nname: x\n",
    "tests/a.probe.yaml": "name: a\nsteps:\n  - goto: https://example.com\n",
    ".env": "",
  });
  await openSettings(path);
  await screen.findByText(/ยังไม่มี environment/);
  await screen.findByText(/ยังไม่มีค่าลับที่ใช้ร่วมกัน/);
  await writeFile(
    join(path, "probevia.config.yaml"),
    "version: 1\nname: x\nenvironments:\n  live:\n    variables: { n: 1, on: true, s: a }\nsettings: { timeout: 7s }\n",
  );
  await screen.findByRole("region", { name: "live" });
  expect(((await label("เวลารอสูงสุดต่อ step")) as HTMLInputElement).value).toBe(
    "7s",
  );
});

it("keeps numbers and true or false as they were", async () => {
  const path = await folder({
    "probevia.config.yaml":
      "version: 1\nname: x\nenvironments:\n  live:\n    variables: { n: 1, on: true }\n",
    "tests/a.probe.yaml": "name: a\nsteps:\n  - goto: https://example.com\n",
  });
  const { user } = await openSettings(path);
  await typeInto(user, await label("ค่าของ n ใน live"), "2");
  await typeInto(user, await label("ค่าของ on ใน live"), "false");
  await waitFor(async () =>
    expect(
      await readFile(join(path, "probevia.config.yaml"), "utf8"),
    ).toContain("{ n: 2, on: false }"),
  );
});

it("lets you choose the language before there is a project", async () => {
  const { user } = await openApp();
  await user.click(nav("ตั้งค่า"));
  await user.click(
    within(await screen.findByRole("group", { name: "ภาษาของแอป" })).getByRole(
      "button",
      { name: "English" },
    ),
  );
  await screen.findByRole("heading", { name: "Settings" });
});

it("changes what a run captures", async () => {
  const path = await shop();
  const { user } = await openSettings(path);
  const choose = async (group: string, name: string) =>
    user.click(
      within(await screen.findByRole("group", { name: group })).getByRole(
        "button",
        { name },
      ),
    );
  await screen.findByText(/probevia-results ของโปรเจกต์ ไม่ส่งออกนอกเครื่อง/);
  await choose("ภาพหน้าจออัตโนมัติ", "ทุก step");
  await choose("เก็บวิดีโอ", "ทุกครั้ง");
  await pick(user, "ความละเอียดวิดีโอ", "เท่าขนาดหน้าต่างจริง");
  await pick(user, "Frame rate", "15 fps");
  await user.click(await label(/^ถ่ายภาพทั้งหน้าเว็บ/));
  await user.click(await label(/^เก็บ network log/));
  await waitFor(async () => {
    const { config } = await loadProject({ cwd: path });
    expect(config.settings).toMatchObject({
      capture: {
        screenshots: "every-step",
        video: "always",
        resolution: "window",
        frameRate: 15,
        fullPage: true,
      },
      network: false,
    });
  });
});

it("downloads browsers in Settings, and goes back to the automatic choice", async () => {
  const path = await shop();
  const file = join(path, "probevia.config.yaml");
  const installed = new Set(["chrome"]);
  const results = [false, true];
  let running = Promise.withResolvers<void>();
  const { user } = await openApp({
    projects: [path],
    driver: { ...fakeDriver(), defaultBrowser: () => "chrome" },
    isBrowserInstalled: (browser) => installed.has(browser),
    downloadBrowser: async (browser, { signal, onProgress }) => {
      onProgress({ file: 2, percent: 60, megabytes: 90 });
      signal.addEventListener("abort", () => running.resolve());
      await running.promise;
      running = Promise.withResolvers();
      if (signal.aborted || !results.shift()) return false;
      installed.add(browser);
      return true;
    },
  });
  await screen.findByRole("table");
  await user.click(nav("ตั้งค่า"));
  const list = await screen.findByRole("list", { name: "เบราว์เซอร์ในเครื่อง" });
  await within(list).findByText("พร้อมใช้");
  expect(within(list).getAllByText("ไม่พบในเครื่อง")).toHaveLength(1);
  expect(list.textContent).toContain("ไม่ใช่ Safari ตัวจริง");

  await user.click(await button("ดาวน์โหลด WebKit"));
  await screen.findByText("ไฟล์ที่ 2 · 60% ของ 90 MB");
  await user.click(await button("ยกเลิกดาวน์โหลด WebKit"));
  await user.click(await button("ดาวน์โหลด WebKit"));
  expect(screen.queryByText(/ดาวน์โหลดไม่สำเร็จ/)).toBeNull();
  await button("ยกเลิกดาวน์โหลด WebKit");
  running.resolve();
  await screen.findByText(/ดาวน์โหลดไม่สำเร็จ/);
  await user.click(await button("ดาวน์โหลด WebKit"));
  await button("ยกเลิกดาวน์โหลด WebKit");
  running.resolve();
  await waitFor(() =>
    expect(within(list).getAllByText("พร้อมใช้")).toHaveLength(2),
  );

  await pick(user, "เบราว์เซอร์", "WebKit");
  await waitFor(async () =>
    expect(await readFile(file, "utf8")).toContain("browser: webkit"),
  );
  await pick(user, "เบราว์เซอร์", "อัตโนมัติ (ตอนนี้ Google Chrome)");
  await waitFor(async () =>
    expect(await readFile(file, "utf8")).not.toContain("browser:"),
  );
});

it("asks to move the app before Claude is told where it is", async () => {
  const path = await shop();
  const place = "/private/var/folders/x/AppTranslocation/1/d/Probevia.app";
  await openApp({ projects: [path], cli: [`${place}/node`, "/app/cli.mjs"] });
  await screen.findByRole("table");
  nav("ตั้งค่า").click();
  await screen.findByText(/ลากแอปไปไว้ใน Applications/);
  expect(screen.queryByRole("button", { name: "คัดลอกข้อความ" })).toBeNull();
});

it("sets up the MCP server for an AI", async () => {
  const path = await shop();
  const { user, calls } = await openSettings(path);
  const configured = async () => (await loadProject({ cwd: path })).config;
  const card = within(
    await screen.findByRole("region", { name: "MCP server ให้ AI ใช้ Probevia" }),
  );
  const shown = card.getByText(/"mcpServers"/).textContent ?? "";
  expect(JSON.parse(shown).mcpServers.probevia.args).toContain(path);
  await user.click(card.getByRole("button", { name: "คัดลอกข้อความ" }));
  expect(JSON.parse(await navigator.clipboard.readText())).toMatchObject({
    mcpServers: { probevia: { command: "/app/node" } },
  });
  await user.click(card.getByRole("button", { name: "เพิ่ม" }));
  const domain = () => label("โดเมนที่ให้ AI เปิดได้");
  await user.type(await domain(), "https://a.example.com/{Enter}");
  await card.findByText(/ต้องเป็นโดเมน/);
  await user.clear(await domain());
  await user.type(await domain(), "shop.example.com{Enter}");
  await card.findByText("มีโดเมนนี้ในรายการแล้ว");
  await user.type(await domain(), "{Escape}");
  await user.click(card.getByRole("button", { name: "เพิ่ม" }));
  await user.type(await domain(), "localhost:3000{Enter}");
  await user.click(await button("เอา shop.example.com ออก"));
  await waitFor(async () =>
    expect((await configured()).allowlist).toEqual(["localhost:3000"]),
  );
  await user.click(await button("เอา localhost:3000 ออก"));
  await card.findByText(/ยังไม่มีโดเมน/);

  await user.click(card.getByRole("checkbox", { name: "เปิด" }));
  await button("MCP server ปิดอยู่");
  expect((await configured()).mcpEnabled).toBe(false);
  await user.click(nav("เทสต์ทั้งหมด"));
  await user.click(await button("MCP server ปิดอยู่"));
  await user.click(await screen.findByRole("checkbox", { name: "เปิด" }));
  await button("MCP server เปิดอยู่");

  await user.click(await button("เปิดดู MCP log"));
  await screen.findByText(/ยังไม่มี log/);
  const log = join(path, "probevia-results/mcp-log/2026-01-02.jsonl");
  await mkdir(dirname(log), { recursive: true });
  await writeFile(log, "");
  await user.click(await button("เปิดดู MCP log"));
  await waitFor(() => expect(calls.shown).toEqual([log]));
});

it("asks for a missing password after a run, then runs", async () => {
  const path = await shop({
    "tests/a.probe.yaml":
      "name: เข้าสู่ระบบ\nsteps:\n  - type: { into: { label: x }, text: '${env.QA_PASSWORD}' }\n",
  });
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("รัน เข้าสู่ระบบ"));
  await user.click(await button("ใส่ค่า QA_PASSWORD"));
  await screen.findByRole("heading", { name: "ใส่ค่า QA_PASSWORD" });
  const save = screen.getByRole<HTMLButtonElement>("button", {
    name: "บันทึก",
  });
  expect(save.disabled).toBe(true);
  const value =
    await screen.findByLabelText<HTMLInputElement>("ค่าของ QA_PASSWORD");
  expect(value.type).toBe("password");
  await user.type(value, "very-secret{Enter}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await screen.findByText("ใส่ค่าแล้ว");
  expect(document.body.innerHTML).not.toContain("very-secret");
  expect(await readFile(join(path, ".env"), "utf8")).toBe(
    "QA_PASSWORD='very-secret'\n",
  );
  await user.click(await button("ใส่ค่า QA_PASSWORD"));
  await user.click(await button("ยกเลิก"));
  await user.click(nav("เทสต์ทั้งหมด"));
  await user.click(await button("รัน เข้าสู่ระบบ"));
  await screen.findByText("ผ่านทั้งหมด");
});
