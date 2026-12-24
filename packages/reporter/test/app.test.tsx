// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/ui/app.js";
import i18n from "../src/ui/i18n.js";
import {
  failedTest,
  failedTwice,
  flakyTest,
  results,
  step,
  test,
  testWithFlows,
} from "./sample.js";

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("th");
});

const button = (name: RegExp) => screen.getByRole("button", { name });

describe("a run with failures", () => {
  it("opens on the step that failed, with its picture and error", () => {
    render(<App results={results([test(), failedTest])} />);
    expect(screen.getByText("พัง 1 จาก 2 test")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ตะกร้า" })).toBeTruthy();
    expect(screen.getByText("พังที่ step 2 จาก 3")).toBeTruthy();
    expect(screen.getByText('คาดว่า <b> แต่เจอ "&"')).toBeTruthy();
    expect(screen.getByText("tests/cart.probe.yaml:4:5")).toBeTruthy();
    expect(screen.getByText('ใช้ locator สำรอง css "#b"')).toBeTruthy();
    expect(
      screen.getByRole("img", { name: "ภาพตอนพัง" }).getAttribute("src"),
    ).toBe("assets/01-cart%20%231-firefox/02-failed.png");
    expect(document.title).toBe("ร้านตัวอย่าง · ผลการ run");
  });

  it("explains steps without a picture", async () => {
    render(<App results={results([failedTest])} />);
    await userEvent.click(button(/3\. press Enter/));
    expect(screen.getByText(/ไม่ได้ run step นี้/)).toBeTruthy();
    await userEvent.click(button(/1\. goto/));
    expect(screen.getByText(/ถ่ายเฉพาะตอนพัง/)).toBeTruthy();
  });

  it("says when the picture file is gone", () => {
    render(<App results={results([failedTest])} />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByText(/ไม่พบไฟล์ assets\/01-cart #1/)).toBeTruthy();
  });

  it("filters the list and opens another test", async () => {
    render(<App results={results([test(), failedTest])} />);
    await userEvent.click(button(/^พัง \(1\)/));
    expect(screen.queryByRole("button", { name: /ค้นหาสินค้า/ })).toBeNull();
    await userEvent.click(button(/^ทั้งหมด/));
    await userEvent.click(button(/ค้นหาสินค้า/));
    expect(screen.getByText("ผ่านทุก step")).toBeTruthy();
  });

  it("shows a failure outside a step", () => {
    const broken = test({
      status: "failed",
      error: "no browser",
      errorAt: { file: "tests/a.probe.ts", line: 3, column: 9 },
      steps: [],
    });
    render(<App results={results([broken])} />);
    expect(screen.getByText("พังนอก step")).toBeTruthy();
    expect(screen.getByText("no browser")).toBeTruthy();
    expect(screen.getByText("tests/a.probe.ts:3:9")).toBeTruthy();
    expect(screen.getByText("ไม่มี step ที่ได้ run")).toBeTruthy();
  });
});

it("lists the files that a step downloaded", async () => {
  const downloads = [
    { name: "a #1.csv", path: "assets/downloads/01/02-a #1.csv", size: 12 },
    { name: "b.zip", path: "assets/downloads/01/02-b.zip", size: 1536 },
    {
      name: "c.iso",
      path: "assets/downloads/01/02-c.iso",
      size: 3 * 1024 ** 2,
    },
  ];
  const steps = [step("goto /"), step('download "a #1.csv"', { downloads })];
  render(<App results={results([test({ steps })])} />);
  expect(screen.queryByText("ไฟล์ที่ดาวน์โหลด")).toBeNull();
  await userEvent.click(button(/2\. download/));
  expect(screen.getByText("ไฟล์ที่ดาวน์โหลด")).toBeTruthy();
  const links = screen.getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))[0]).toBe(
    "assets/downloads/01/02-a%20%231.csv",
  );
  expect(links.map((link) => link.parentElement?.textContent)).toEqual([
    "a #1.csv 12 B",
    "b.zip 1.5 KB",
    "c.iso 3.0 MB",
  ]);
});

it("shows the value that a step kept", () => {
  const saved = { name: "order", value: "A-1042" };
  const steps = [step('read css "p" → order', { saved })];
  render(<App results={results([test({ steps })])} />);
  expect(screen.getByText("ค่าที่เก็บจากหน้าเว็บ")).toBeTruthy();
  expect(screen.getByText("order = A-1042")).toBeTruthy();
});

it("shows what a command printed", async () => {
  const steps = [
    step('shell "a"', { output: { exitCode: 0, stdout: "ok", stderr: "" } }),
    step('shell "b"', { output: { stdout: "", stderr: "" } }),
  ];
  render(<App results={results([test({ steps })])} />);
  expect(screen.getByText("exit code 0")).toBeTruthy();
  expect(screen.getByText("ok").tagName).toBe("PRE");
  expect(screen.queryByText("stderr")).toBeNull();
  await userEvent.click(button(/2\. shell/));
  expect(screen.getByText("ถูกปิดก่อนจบ")).toBeTruthy();
  expect(screen.getByText("คำสั่งไม่ได้พิมพ์อะไร")).toBeTruthy();
});

describe("reusable steps", () => {
  it("open on the step that failed inside them", () => {
    render(<App results={results([testWithFlows(true)])} />);
    expect(button(/2\. type a/).getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("flows/fill.flow.yaml:3:5")).toBeTruthy();
    expect(screen.getByText("flows/login.flow.yaml:7:5")).toBeTruthy();
    expect(screen.getByText("tests/pay.probe.yaml:4:5")).toBeTruthy();
    const groups = screen.getAllByRole("button", { name: /use login/ });
    expect(groups.map((group) => group.getAttribute("aria-expanded"))).toEqual([
      "true",
      "false",
    ]);
    expect(groups[0]?.textContent).toContain("พัง");
    expect(groups[1]?.textContent).toContain("ข้าม");
  });

  it("are a group that opens and closes", async () => {
    render(<App results={results([testWithFlows(false)])} />);
    const [first, second] = screen.getAllByRole("button", {
      name: /use login เข้าสู่ระบบ/,
    });
    expect(first?.textContent).toContain("2 step");
    expect(screen.queryByRole("button", { name: /4\. goto/ })).toBeNull();
    await userEvent.click(second as HTMLElement);
    expect(button(/4\. goto \/login/)).toBeTruthy();
    await userEvent.click(first as HTMLElement);
    expect(screen.queryByRole("button", { name: /1\. goto/ })).toBeNull();
    expect(button(/3\. goto \/pay/)).toBeTruthy();
  });
});

it("shows the steps of hooks apart from the steps of the test", async () => {
  const steps = [
    step("goto /login", { phase: "beforeEach" }),
    step("goto /pay"),
    step("goto /clean", { phase: "afterEach" }),
  ];
  render(<App results={results([test({ steps })])} />);
  const headings = () =>
    screen
      .getAllByRole("heading", { level: 3 })
      .map(({ textContent }) => textContent);
  expect(headings()).toEqual(["ก่อน test", "Step", "หลัง test"]);
  expect(button(/2\. goto \/pay/)).toBeTruthy();
  await userEvent.click(button(/English/));
  expect(headings()).toEqual(["Before the test", "Steps", "After the test"]);
});

describe("a test that ran again", () => {
  it("is flaky when it passed later", async () => {
    render(<App results={results([flakyTest])} />);
    expect(screen.getByText(/ผ่านทั้งหมด 1 test/)).toBeTruthy();
    expect(screen.getByText(/flaky 1/)).toBeTruthy();
    expect(button(/· flaky/)).toBeTruthy();
    expect(screen.getByText(/แล้วผ่านในรอบที่ 2/)).toBeTruthy();
    expect(screen.getByText("ปุ่มหาย")).toBeTruthy();
    expect(screen.getByText("tests/search.probe.yaml:7:5")).toBeTruthy();
  });

  it("shows the earlier errors when it failed every time", () => {
    render(<App results={results([failedTwice])} />);
    expect(screen.getByText("พังที่ step 2 จาก 3")).toBeTruthy();
    expect(screen.getByText("ปุ่มหาย")).toBeTruthy();
    expect(screen.queryByText(/flaky/)).toBeNull();
  });
});

describe("a kept session", () => {
  it.each([
    ["created", /เก็บ session ไว้ให้ test ต่อไป/],
    ["reused", "ใช้ session เดิมของ login"],
    ["renewed", /จึง login ใหม่/],
  ] as const)("says that it was %s", (state, text) => {
    const session = { flow: "login", state };
    render(<App results={results([test({ session })])} />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("explains the steps that did not run", () => {
    const skipped = step("goto /login", {
      status: "skipped",
      reusedSession: true,
    });
    render(<App results={results([test({ steps: [skipped] })])} />);
    expect(screen.getByText(/ใช้ session ที่ login ไว้แล้ว/)).toBeTruthy();
  });
});

it("shows which rows of a data pool were used", () => {
  const pools = [{ pool: "phone", row: 3, values: { number: "0812" } }];
  render(<App results={results([test({ pools })])} />);
  const [row] = within(
    screen.getByRole("list", { name: "ข้อมูลใช้ครั้งเดียวที่ใช้ไป" }),
  ).getAllByRole("listitem");
  expect(row?.textContent).toBe("ใช้ข้อมูล phone แถวที่ 3number 0812");
});

describe("a run that passed", () => {
  const pictured = test({
    steps: [
      step("goto /", { screenshotError: "crashed" }),
      step('screenshot "หน้าแรก"', {
        line: 5,
        durationMs: 1500,
        screenshots: [
          { name: "หน้าแรก", path: "assets/a/02.png", automatic: false },
        ],
      }),
      step("press Enter", {
        line: 6,
        screenshots: [
          { name: "after", path: "assets/a/03.png", automatic: true },
        ],
      }),
    ],
  });

  it("opens on the last picture", async () => {
    render(<App results={results([pictured])} />);
    expect(screen.getByText("ผ่านทั้งหมด 1 test")).toBeTruthy();
    expect(screen.getByRole("img", { name: "ภาพหลังจบ step" })).toBeTruthy();
    await userEvent.click(button(/2\. screenshot/));
    expect(screen.getByRole("img", { name: "หน้าแรก" })).toBeTruthy();
    expect(screen.getByText("1.5 s")).toBeTruthy();
    await userEvent.click(button(/1\. goto/));
    expect(screen.getByText("ถ่ายภาพไม่ได้: crashed")).toBeTruthy();
  });

  it("switches to English", async () => {
    render(
      <App
        results={results([test()], {
          project: undefined,
          environment: undefined,
          capture: { ...results([]).capture, screenshots: "off" },
        })}
      />,
    );
    await userEvent.click(button(/English/));
    expect(screen.getByRole("heading", { name: "Run results" })).toBeTruthy();
    expect(screen.getByText("All tests passed (1)")).toBeTruthy();
    expect(screen.getByText(/capture.screenshots is off/)).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");
  });

  it("shows the errors of the engine in the chosen language", async () => {
    await i18n.changeLanguage("en");
    render(
      <App
        results={results([
          { ...failedTest, error: "ไม่พบ element button (รอ 10 ms)" },
        ])}
      />,
    );
    expect(
      screen.getByText("The element button was not found (waited 10 ms)"),
    ).toBeTruthy();
  });
});

it("keeps the rows of a table apart", async () => {
  const row = { number: 1, label: "หูฟัง", file: "data/a.csv", line: 2 };
  render(
    <App
      results={results([
        test({ row }),
        test({ row: { ...row, number: 2, label: "", line: 3 } }),
      ])}
    />,
  );
  expect(screen.getByText("data/a.csv:2")).toBeTruthy();
  await userEvent.click(button(/แถวที่ 2/));
  expect(screen.getByText("data/a.csv:3")).toBeTruthy();
  await i18n.changeLanguage("en");
  expect(button(/Row 1: หูฟัง/)).toBeTruthy();
});
