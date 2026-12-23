// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/ui/app.js";
import i18n from "../src/ui/i18n.js";
import { failedTest, results, step, test } from "./sample.js";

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
    const broken = test({ status: "failed", error: "no browser", steps: [] });
    render(<App results={results([broken])} />);
    expect(screen.getByText("พังนอก step")).toBeTruthy();
    expect(screen.getByText("no browser")).toBeTruthy();
    expect(screen.getByText("ไม่มี step ที่ได้ run")).toBeTruthy();
  });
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
          capture: { screenshots: "off" },
        })}
      />,
    );
    await userEvent.click(button(/English/));
    expect(screen.getByRole("heading", { name: "Run results" })).toBeTruthy();
    expect(screen.getByText("All tests passed (1)")).toBeTruthy();
    expect(screen.getByText(/capture.screenshots is off/)).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");
  });
});
