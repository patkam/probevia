// @vitest-environment jsdom
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseFlow } from "@probevia/core";
import type { Step } from "@probevia/schema";
import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { button, fakeDriver, nav, openApp, shop } from "./open-app.js";
import { picked, search, watchedDriver } from "./watched-driver.js";

const login = "flows/login.flow.yaml";
const loginText = `name: เข้าสู่ระบบ
params:
  user: qa
  password:
steps:
  # หน้า login
  - goto: "/login"
  - type: { into: { label: อีเมล }, text: "\${user}" }
  - type: { into: { label: รหัสผ่าน }, text: "\${password}" }
`;

const usingLogin = (name: string) =>
  `name: ${name}\nsteps:\n  - use: login\n    with: { password: "1" }\n`;

const files = {
  [login]: loginText,
  "tests/a.probe.yaml": usingLogin("ดูตะกร้า"),
  "tests/b.probe.yaml": usingLogin("จ่ายเงิน"),
  "tests/c.probe.yaml": usingLogin("ดูประวัติ"),
};

async function openFlows(
  given: Record<string, string> = files,
  options: Parameters<typeof openApp>[0] = {},
) {
  const path = await shop(given);
  const app = await openApp({ projects: [path], ...options });
  await app.user.click(nav("ขั้นตอนใช้ซ้ำ"));
  await screen.findByRole("heading", { name: "ขั้นตอนใช้ซ้ำ" });
  const read = (file = login) => readFile(join(path, file), "utf8");
  return { ...app, path, read };
}

const item = async (name: RegExp) =>
  within(
    await screen.findByRole("region", { name: "รายการขั้นตอนใช้ซ้ำ" }),
  ).findByRole("button", { name });

describe("the reusable steps page", () => {
  it("changes the steps once for every test that uses them", async () => {
    const executed: Step[] = [];
    const { user, read } = await openFlows(files, {
      driver: fakeDriver(async (step) => {
        executed.push(step);
      }),
    });
    await user.click(await item(/^เข้าสู่ระบบ3 step · ใช้ใน 3 เทสต์/));
    await screen.findByText("ใช้ใน 3 เทสต์ · ตัวแปร user, password");
    const users = screen.getByRole("list", { name: "เทสต์ที่เรียกใช้" });
    await waitFor(() =>
      expect(
        within(users)
          .getAllByRole("button")
          .map(({ textContent }) => textContent),
      ).toEqual(["ดูตะกร้า", "จ่ายเงิน", "ดูประวัติ"]),
    );
    await user.click(await button("แก้ step"));
    await user.click(await button("เปิดหน้า /login"));
    await user.type(await screen.findByLabelText("URL"), "/new");
    await screen.findByText("บันทึกแล้วมีผลกับ 3 เทสต์ที่เรียกใช้");
    await user.click(await button("บันทึก"));
    await screen.findByText("บันทึกแล้ว 3 เทสต์ที่เรียกใช้จะรันด้วย step ใหม่");
    expect(await read()).toBe(loginText.replace('"/login"', "/login/new"));

    await user.click(nav("เทสต์ทั้งหมด"));
    await user.click(await button("รันทั้งหมด"));
    await waitFor(() =>
      expect(
        executed.filter((step) => "goto" in step && step.goto !== "/"),
      ).toEqual(Array(3).fill({ goto: "/login/new" })),
    );
    await waitFor(() =>
      expect(executed.filter((step) => "type" in step)).toHaveLength(6),
    );
  });

  it("does not delete steps that tests use, and says which tests", async () => {
    const { user, path } = await openFlows();
    await user.click(await button("แก้ step"));
    await user.click(await button("ลบขั้นตอนนี้"));
    const dialog = await screen.findByRole("dialog", {
      name: "ยังลบ เข้าสู่ระบบ ไม่ได้",
    });
    await within(dialog).findByRole("button", { name: "จ่ายเงิน" });
    await user.click(within(dialog).getByRole("button", { name: "ดูตะกร้า" }));
    await screen.findByRole("heading", { name: "ดูตะกร้า" });
    await stat(join(path, login));
  });

  it("deletes steps that nothing uses", async () => {
    const { user, path } = await openFlows({
      [login]: loginText,
      "flows/two.flow.yaml": "name: two\nsteps:\n  - goto: /\n",
    });
    await user.click(await item(/^เข้าสู่ระบบ/));
    await screen.findByText("ยังไม่มีเทสต์เรียกใช้");
    await user.click(await button("แก้ step"));
    await user.click(await button("ลบขั้นตอนนี้"));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "ยกเลิก",
      }),
    );
    await user.click(await button("ลบขั้นตอนนี้"));
    await user.click(await button("ลบเลย"));
    await waitFor(() => expect(screen.queryByText("เข้าสู่ระบบ")).toBeNull());
    await expect(stat(join(path, login))).rejects.toThrow();
  });

  it("creates steps from nothing and finds their variables", async () => {
    const { user, path } = await openFlows({});
    await user.click(await button("สร้างเปล่า"));
    await screen.findByText("ต้องมีอย่างน้อย 1 step");
    await user.click(await button("เปิดหน้า"));
    await user.type(
      await screen.findByLabelText("URL"),
      "/u/${{user}/${{lang}",
    );
    const name = await screen.findByLabelText("ชื่อขั้นตอน");
    await user.clear(name);
    await screen.findByText("ใส่ชื่อขั้นตอนก่อนบันทึก");
    await user.type(name, "เปิดหน้าผู้ใช้");
    await user.click(await screen.findByLabelText("แต่ละเทสต์ส่งค่า lang เอง"));
    await user.click(screen.getByLabelText("แต่ละเทสต์ส่งค่า lang เอง"));
    await user.type(await screen.findByLabelText("ค่าตั้งต้นของ lang"), "th");

    await user.click(nav("เทสต์ทั้งหมด"));
    await user.click(nav("ขั้นตอนใช้ซ้ำ"));
    await item(/^เปิดหน้าผู้ใช้1 stepยังไม่บันทึก/);
    await user.click(await button("สร้างเปล่า"));
    await user.click(await button("บันทึก"));
    await screen.findByText("บันทึกแล้ว เรียกใช้จากเทสต์ได้เลย");
    const [file = ""] = (await readdir(join(path, "flows"))).filter((name) =>
      name.includes("เปิดหน้าผู้ใช้"),
    );
    const source = await readFile(join(path, "flows", file), "utf8");
    expect(parseFlow(file, source).flow).toEqual({
      name: "เปิดหน้าผู้ใช้",
      params: { user: null, lang: "th" },
      steps: [{ goto: "/u/${user}/${lang}" }],
    });
  });

  it("follows the variables that steps use, and undoes with them", async () => {
    const { user, read } = await openFlows({ [login]: loginText });
    await user.click(await button("แก้ step"));
    const sent = (name: string) =>
      screen.queryByLabelText<HTMLInputElement>(`แต่ละเทสต์ส่งค่า ${name} เอง`);
    await user.click(await button("เปิดหน้า /login"));
    const url = await screen.findByLabelText("URL");
    await user.type(url, "?x=${{shop}");
    expect(sent("shop")?.checked).toBe(true);
    await user.type(url, "{Backspace}");
    expect(sent("shop")).toBeNull();
    await user.click(await button("ลบ step 3"));
    screen.getByText("ยังไม่มี step ใช้");
    await user.click(sent("password") as HTMLElement);
    expect(sent("password")).toBeNull();
    await user.type(screen.getByLabelText("ชื่อขั้นตอน"), "ใหม่");
    await user.type(screen.getByLabelText("ค่าตั้งต้นของ user"), "1");
    await user.click(await button("บันทึก"));
    await screen.findByText(/^บันทึกแล้ว/);
    expect(await read()).toContain("name: เข้าสู่ระบบใหม่\nparams:\n  user: qa1\n");
    await user.click(await button("แก้ step"));
    for (;;) {
      const undo = await screen.findByRole<HTMLButtonElement>("button", {
        name: "ย้อนกลับ",
      });
      if (undo.disabled) break;
      await user.click(undo);
    }
    await user.click(await button("บันทึก"));
    await screen.findByText(/^บันทึกแล้ว/);
    expect(await read()).toBe(loginText);
  });

  it("forgets changes on cancel and keeps the login on request", async () => {
    const { user, read } = await openFlows();
    await user.click(await button("แก้ step"));
    await user.click(await button("ลบ step 1"));
    await user.click(await button("ยกเลิก"));
    await button("แก้ step");
    expect(await read()).toBe(loginText);
    const keep = () =>
      screen.getByLabelText<HTMLInputElement>("จำการเข้าสู่ระบบไว้ทั้งรอบการรัน");
    await user.click(keep());
    await waitFor(() => expect(keep().checked).toBe(true));
    expect(await read()).toContain("keepSession: true");
  });

  it("shows steps that call each other, broken files and lost steps", async () => {
    const { user, path } = await openFlows({
      [login]: loginText,
      "flows/buy.flow.yaml":
        'name: ซื้อ\nsteps:\n  - use: login\n    with: { password: "1" }\n',
      "flows/broken.flow.yaml": "steps: 1\n",
    });
    await user.click(await item(/^broken/));
    await screen.findAllByText(/broken\.flow\.yaml/);
    await user.click(await item(/^เข้าสู่ระบบ/));
    const callers = await screen.findByRole("list", {
      name: "ขั้นตอนอื่นที่เรียกใช้",
    });
    await user.click(within(callers).getByRole("button", { name: "ซื้อ" }));
    await screen.findByText("เรียกใช้ขั้นตอน", { exact: false });
    await user.click(await item(/^เข้าสู่ระบบ/));
    await user.click(await button("แก้ step"));
    await user.click(
      within(await screen.findByRole("group", { name: "เพิ่ม step" })).getByRole(
        "button",
        { name: "เรียกใช้ขั้นตอน" },
      ),
    );
    const choices = await screen.findByRole("group", {
      name: "ขั้นตอนที่เรียกใช้",
    });
    expect(
      within(choices)
        .queryAllByRole("button")
        .map(({ textContent }) => textContent),
    ).toEqual(["brokenอ่านไฟล์ไม่ได้"]);
    await user.click(await button("ยกเลิก"));
    await writeFile(join(path, login), loginText.replace("เข้าสู่ระบบ", "login"));
    await item(/^login/);
  });
});

describe("recording and pointing for reusable steps", () => {
  it("records new steps into a flow file that runs", async () => {
    const watched = watchedDriver();
    const { user, path } = await openFlows({}, { driver: watched.driver });
    await user.click(await button("อัดขั้นตอนใหม่"));
    await screen.findByRole("heading", { name: "อัดขั้นตอนใหม่" });
    await user.type(await screen.findByLabelText("ชื่อขั้นตอน"), "ค้นหา");
    await user.click(await button("เริ่ม record"));
    await screen.findByText("กำลังอัด");
    act(() => watched.events().action({ type: "click", element: search }));
    await screen.findByText("2 step");
    await user.click(await button("หยุดและแก้ step"));
    expect(
      (await screen.findByLabelText<HTMLInputElement>("ชื่อขั้นตอน")).value,
    ).toBe("ค้นหา");
    const names = await readdir(join(path, "flows"));
    const file = names.find((name) => name.includes("ค้นหา")) ?? "";
    const source = await readFile(join(path, "flows", file), "utf8");
    expect(parseFlow(file, source).flow).toMatchObject({
      name: "ค้นหา",
      steps: [{ goto: "/" }, { click: { role: "button", name: "ค้นหา" } }],
    });
  });

  it("points and records more, also before the first save", async () => {
    const watched = watchedDriver();
    const { user } = await openFlows({}, { driver: watched.driver });
    await user.click(await button("สร้างเปล่า"));
    await user.click(await button("ชี้ element"));
    await screen.findByRole("region", { name: /โหมดชี้/ });
    act(() => watched.events().picked(picked()));
    await user.click(await button("คลิกปุ่มนี้"));
    await user.click(await button("ปิด browser"));
    await user.click(await button("อัดต่อท้าย"));
    await screen.findByText("กำลังอัด");
    act(() => watched.events().action({ type: "press", key: "Escape" }));
    await screen.findByText("1 step");
    await user.click(await button("หยุดและแก้ step"));
    await button("กดปุ่ม Escape");
    await button("คลิกปุ่ม ค้นหา");
  });
});

describe("a step that uses reusable steps", () => {
  it("counts the tests, warns about values and opens the steps", async () => {
    const { user, path } = await openFlows({
      ...files,
      "flows/out.flow.yaml": "name: ออกจากระบบ\nsteps:\n  - goto: /out\n",
      "tests/d.probe.yaml":
        "name: ใหม่\nsteps:\n  - use: login\n    with: { old: x }\n  - use: gone\n",
    });
    await user.click(nav("เทสต์ทั้งหมด"));
    await user.click(await button("เปิด ใหม่"));
    await button("เรียกใช้ขั้นตอน เข้าสู่ระบบ (3 step)ยังไม่ได้ส่งค่า password");
    await screen.findByText("แก้ก่อนรัน เพราะ step เหล่านี้จะรันไม่ได้");
    await screen.findByText("ไม่พบขั้นตอน gone");
    await user.click(await button("ไปที่ step 1"));
    await user.type(await screen.findByLabelText("password"), "1");
    await screen.findByText("ขั้นตอนนี้ไม่รับค่า old");
    await user.click(await button("เอาค่า old ออก"));
    await user.click(await button("ลบ step 2"));
    await waitFor(() => expect(screen.queryByText(/^แก้ก่อนรัน/)).toBeNull());
    const choices = within(
      await screen.findByRole("group", { name: "ขั้นตอนที่เรียกใช้" }),
    );
    choices.getByRole("button", { name: /^เข้าสู่ระบบ3 step · ใช้ใน 4 เทสต์/ });
    await user.click(choices.getByRole("button", { name: /^ออกจากระบบ/ }));
    await user.click(await button("บันทึก"));
    await choices.findByRole("button", {
      name: /^ออกจากระบบ1 step · ใช้ใน 1 เทสต์/,
    });
    choices.getByRole("button", { name: /^เข้าสู่ระบบ3 step · ใช้ใน 3 เทสต์/ });
    expect(await readFile(join(path, "tests/d.probe.yaml"), "utf8")).toBe(
      "name: ใหม่\nsteps:\n  - use: out\n",
    );
    await user.click(choices.getByRole("button", { name: /^ออกจากระบบ/ }));
    await user.click(await button("เปิดขั้นตอนนี้"));
    await screen.findByText("ใช้ใน 1 เทสต์ · ไม่มีตัวแปร");
  });
});
