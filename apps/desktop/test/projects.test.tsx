// @vitest-environment jsdom
import { readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { loadProject } from "@probevia/core";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  button,
  folder,
  nav,
  openApp,
  pick,
  shop,
  typeInto,
} from "./open-app.js";

it("creates the sample test in the language of the app", async () => {
  const { user, calls } = await openApp({ language: "en" });
  const next = async () => user.click(await button("Next"));
  await user.click(await button("New project"));
  await typeInto(user, screen.getByLabelText("Project name"), "shop");
  calls.folder = await folder();
  await user.click(await button("Choose folder…"));
  await screen.findByText(/^The project will be at/);
  await next();
  const url = screen.getByLabelText("Website URL");
  await typeInto(user, url, "https://shop.example.com");
  await user.click(await button("Create project"));
  await user.click(await button("See tests"));
  await button("Open the home page");
});

it("creates a project with one site and two environments, like probevia init", async () => {
  const { user, calls } = await openApp();
  const location = await folder({
    "ร้านค้า/probevia.config.yaml": "version: 1\nname: x\n",
  });
  const next = async () => user.click(await button("ถัดไป"));
  await user.click(await button("สร้างโปรเจกต์ใหม่"));
  await next();
  expect(screen.getByRole("alert").textContent).toBe("ต้องใส่ค่านี้");
  await typeInto(user, screen.getByLabelText("ชื่อโปรเจกต์"), "ร้านค้า");
  await next();
  expect(screen.getByRole("alert").textContent).toBe("ยังไม่ได้เลือกโฟลเดอร์");
  calls.folder = location;
  await user.click(await button("เลือกโฟลเดอร์…"));
  expect(calls.folderTitle).toBe("เลือกที่เก็บโปรเจกต์ใหม่");
  await screen.findByText(`โปรเจกต์จะอยู่ที่ ${join(location, "ร้านค้า")}`);
  await next();
  const url = screen.getByLabelText("URL ของเว็บ");
  await typeInto(user, url, "shop.example.com");
  expect(screen.getByRole("alert").textContent).toContain("http://");
  await pick(user, "เบราว์เซอร์", "Firefox");
  await typeInto(user, url, "https://dev.example.com");
  await user.click(await button("ย้อนกลับ"));
  await next();
  const names = () => screen.getAllByLabelText("ชื่อ environment");
  await user.click(await button("เพิ่ม environment"));
  await user.type(names()[2] as HTMLElement, "dev");
  await user.click(await button("สร้างโปรเจกต์"));
  expect(screen.getByRole("alert").textContent).toBe("มีชื่อนี้แล้ว");
  const removes = screen.getAllByRole("button", { name: "เอา dev ออก" });
  await user.click(removes[1] as HTMLElement);
  const staging = screen.getByLabelText("URL ของ staging");
  await user.clear(staging);
  await user.type(staging, "https://staging.example.com");
  await user.click(await button("สร้างโปรเจกต์"));
  await screen.findByText(/มีโปรเจกต์อยู่แล้วที่/);

  for (const _ of [1, 2, 3]) await user.click(await button("ย้อนกลับ"));
  await typeInto(user, screen.getByLabelText("ชื่อโปรเจกต์"), "ร้านใหม่");
  for (const _ of [1, 2]) await next();
  await user.click(await button("สร้างโปรเจกต์"));
  await screen.findByRole("heading", { name: "สร้างโปรเจกต์ ร้านใหม่ แล้ว" });
  await user.click(await button("อัดเทสต์แรก"));
  await screen.findByRole("heading", { name: "อัดเทสต์ใหม่" });
  await waitFor(() => expect(calls.title).toBe("Probevia — ร้านใหม่"));

  const path = join(location, "ร้านใหม่");
  expect(calls.saved).toMatchObject({
    current: path,
    projects: [{ path, name: "ร้านใหม่" }],
  });
  const { config } = await loadProject({ cwd: path, envName: "staging" });
  expect(config.settings.browser).toBe("firefox");
  expect(config.targets.web?.baseUrl).toBe("https://staging.example.com");
});

it("explains a folder that is not a project, then creates one there", async () => {
  const { user, calls } = await openApp();
  calls.folder = await folder();
  await user.click(await button("เปิดโปรเจกต์ที่มีอยู่"));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("ไม่มี probevia.config.yaml");
  await user.click(
    within(dialog).getByRole("button", { name: "สร้างโปรเจกต์ที่นี่" }),
  );
  const name = await screen.findByLabelText("ชื่อโปรเจกต์");
  expect((name as HTMLInputElement).value).toBe(basename(calls.folder));
  await user.click(await button("ถัดไป"));
  await screen.findByText(`โปรเจกต์จะอยู่ที่ ${calls.folder}`);
  await user.click(await button("ยกเลิก"));

  calls.folder = await folder({ "probevia.config.yaml": "nam: x\n" });
  await user.click(await button("เปิดโปรเจกต์ที่มีอยู่"));
  await screen.findByRole("heading", { name: "อ่านการตั้งค่าไม่ได้" });
  calls.folder = await shop({}, "ร้านเดิม");
  await user.click(await button("เลือกโฟลเดอร์อื่น"));
  await screen.findByRole("table");
  await waitFor(() => expect(calls.title).toBe("Probevia — ร้านเดิม"));
  calls.folder = undefined;
  await user.click(await button(/สลับโปรเจกต์/));
  await user.click(
    await screen.findByRole("menuitem", { name: "เปิดโปรเจกต์ที่มีอยู่…" }),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("shows another project's tests, runs and dashboard after switching", async () => {
  const first = await shop();
  const second = await shop(
    { "tests/a.probe.yaml": "name: เฉพาะร้านสอง\nsteps:\n  - goto: /\n" },
    "ร้านสอง",
  );
  const { user, calls } = await openApp({ projects: [first, second] });
  await screen.findByText("เปิดหน้าแรก");
  await user.click(await button(/สลับโปรเจกต์/));
  const items = await screen.findAllByRole("menuitem");
  await user.click(items[1] as HTMLElement);
  await screen.findByText("เฉพาะร้านสอง");
  await waitFor(() => expect(calls.title).toBe("Probevia — ร้านสอง"));
  await user.click(nav("ภาพรวม"));
  await screen.findByText(second);
  await user.click(nav("ผลการรัน"));
  await screen.findByText("ยังไม่เคยรันเทสต์ในโปรเจกต์นี้");
});

it("edits, opens and removes projects from the manage page", async () => {
  const first = await shop({}, "ร้านแรก");
  const second = await shop({}, "ร้านสอง");
  const { user, calls } = await openApp({ projects: [first, second] });
  await screen.findByRole("table");
  await user.click(await button(/สลับโปรเจกต์/));
  await user.click(
    await screen.findByRole("menuitem", { name: "จัดการโปรเจกต์…" }),
  );
  const list = await screen.findByRole("list", { name: "รายการโปรเจกต์" });
  await user.click(within(list).getAllByRole("button")[1] as HTMLElement);
  const name = await screen.findByLabelText("ชื่อโปรเจกต์");
  await user.clear(name);
  await user.keyboard("{Enter}");
  expect(screen.getByRole("alert").textContent).toBe("ต้องใส่ค่านี้");
  await user.keyboard("{Escape}");
  await typeInto(user, name, "ชื่อใหม่");
  await waitFor(() =>
    expect(calls.saved).toMatchObject({
      projects: [{}, { path: second, name: "ชื่อใหม่" }],
    }),
  );
  await typeInto(
    user,
    screen.getByLabelText("URL ของเว็บ"),
    "https://new.example.com",
  );
  await pick(user, "เบราว์เซอร์", "WebKit");
  await within(list).findByText("WebKit · 1 เทสต์");
  const config = await readFile(join(second, "probevia.config.yaml"), "utf8");
  expect(config).toContain("https://new.example.com");
  expect(config).toContain("name: ชื่อใหม่");
  await user.click(await button("เปิดในโฟลเดอร์"));
  expect(calls.shown).toEqual([second]);
  await user.click(await button("เปิดโปรเจกต์นี้"));
  await waitFor(() => expect(calls.title).toBe("Probevia — ชื่อใหม่"));

  await user.click(await button(/สลับโปรเจกต์/));
  await user.click(
    await screen.findByRole("menuitem", { name: "จัดการโปรเจกต์…" }),
  );
  await user.click(await button("เอาออกจากรายการ"));
  await waitFor(() =>
    expect(calls.saved).toMatchObject({
      current: first,
      projects: [{ path: first }],
    }),
  );
  await loadProject({ cwd: second });
  await user.click(await button("เอาออกจากรายการ"));
  await screen.findByRole("heading", { name: "เริ่มจากโปรเจกต์" });
});

it("shows a missing folder without breaking, and notices when it is back", async () => {
  const path = await shop();
  const moved = join(dirname(path), `${basename(path)}-moved`);
  const other = await shop({}, "ร้านสอง");
  await rename(path, moved);
  const { user } = await openApp({ projects: [path, other] });
  await screen.findByRole("heading", { name: "ไม่พบโฟลเดอร์" });
  await user.click(nav("ตั้งค่า"));
  await screen.findByRole("group", { name: "ภาษาของแอป" });
  await user.click(await button(/สลับโปรเจกต์/));
  await user.click(
    await screen.findByRole("menuitem", { name: "จัดการโปรเจกต์…" }),
  );
  await within(await screen.findByRole("list")).findByText("ไม่พบโฟลเดอร์");
  await rename(moved, path);
  await user.click(await button("เอาออกจากรายการ"));
  await screen.findByLabelText("ชื่อโปรเจกต์");
});

it("offers to create the config again when it is gone", async () => {
  const path = await folder();
  const { user } = await openApp({ projects: [path] });
  await screen.findByRole("heading", { name: "ไม่มี probevia.config.yaml" });
  await user.click(await button("สร้างโปรเจกต์ที่นี่"));
  await user.click(await button("ยกเลิก"));
  await writeFile(join(path, "probevia.config.yaml"), "version: 1\nnam: x\n");
  await screen.findByRole("heading", { name: "อ่านการตั้งค่าไม่ได้" });
  await writeFile(join(path, "probevia.config.yaml"), "version: 1\nname: x\n");
  await screen.findByRole("heading", { name: "โปรเจกต์นี้ยังไม่มีเทสต์" });
  await user.click(await button("อัดเทสต์แรก"));
  await screen.findByRole("heading", { name: "อัดเทสต์ใหม่" });
  await user.click(nav("ขั้นตอนใช้ซ้ำ"));
  await screen.findByRole("heading", {
    name: "โปรเจกต์นี้ยังไม่มีขั้นตอนใช้ซ้ำ",
  });
  await user.click(nav("เทสต์ทั้งหมด"));
  await screen.findByRole("heading", { name: "โปรเจกต์นี้ยังไม่มีเทสต์" });
});
