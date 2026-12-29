// @vitest-environment jsdom
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseTest } from "@probevia/core";
import type { Results, Step, StepReport, TestReport } from "@probevia/schema";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { button, nav, openApp, pick, shop } from "./open-app.js";
import { picked, watchedDriver } from "./watched-driver.js";

const file = "tests/cart.probe.yaml";
const yaml =
  "name: ตะกร้า\nsteps:\n  - goto: /\n  - click: { role: button, name: ซื้อ }\n  - goto: /pay\n";
const startedAt = "2026-12-23T07:10:23.000Z";
const id = (number: number) =>
  `20261223-${String(number).padStart(6, "0")}-aaaaaa`;

const step = (extra: Partial<StepReport> = {}): StepReport => ({
  description: 'goto "/"',
  step: { goto: "/" },
  line: 3,
  column: 5,
  status: "passed",
  durationMs: 12,
  screenshots: [],
  ...extra,
});

const test = (extra: Partial<TestReport> = {}): TestReport => ({
  file,
  name: "ตะกร้า",
  tags: [],
  browser: "chromium",
  status: "passed",
  startedAt,
  durationMs: 1234,
  steps: [step()],
  ...extra,
});

const failing = (
  problem: StepReport["problem"],
  extra: Partial<StepReport> = {},
  testExtra: Partial<TestReport> = {},
) =>
  test({
    status: "failed",
    error: "ไม่พบ element",
    steps: [
      step(),
      step({
        step: { click: { role: "button", name: "ซื้อ" } },
        line: 4,
        status: "failed",
        error: "ไม่พบ element",
        ...(problem ? { problem } : {}),
        ...extra,
      }),
      step({ step: { goto: "/pay" }, line: 5, status: "skipped" }),
    ],
    ...testExtra,
  });

const picture = { name: "failed", path: "assets/a b/1.png", automatic: true };

interface Saved {
  tests: TestReport[];
  capture?: Partial<Results["capture"]>;
  files?: Record<string, string>;
}

async function savedRuns(runs: Saved[]) {
  const path = await shop({ [file]: yaml });
  for (const [index, { tests, capture, files = {} }] of runs.entries()) {
    const folder = join(path, "probevia-results", id(index + 1));
    const results: Results = {
      version: 1,
      id: id(index + 1),
      environment: "dev",
      status: tests.some(({ status }) => status === "failed")
        ? "failed"
        : "passed",
      startedAt,
      durationMs: 2000,
      capture: {
        screenshots: "on-failure",
        video: "on-failure",
        network: true,
        storage: true,
        ...capture,
      },
      tests,
    };
    await mkdir(join(folder, "assets/a b"), { recursive: true });
    await writeFile(join(folder, "results.json"), JSON.stringify(results));
    await writeFile(join(folder, "report.html"), "");
    for (const [name, text] of Object.entries(files)) {
      await writeFile(join(folder, name), text);
    }
  }
  return path;
}

async function openResult(
  run: Saved,
  options: Parameters<typeof openApp>[0] = {},
) {
  const path = await savedRuns([run]);
  const app = await openApp({ projects: [path], ...options });
  const english = options.language === "en";
  await app.user.click(nav(english ? "Runs" : "ผลการรัน"));
  await app.user.click(await screen.findByRole("button", { name: /^ตะกร้า/ }));
  await screen.findByRole("heading", { level: 1, name: /^ตะกร้า/ });
  const folder = join(path, "probevia-results", id(1));
  return { ...app, path, folder };
}

const page = () => document.body.textContent ?? "";

describe("a failed test", () => {
  it("says what broke, and leads to the step", async () => {
    const problem = { kind: "notFound", expected: 'button "ซื้อ"' } as const;
    const { user } = await openResult({
      tests: [failing(problem, { screenshots: [picture] })],
    });
    expect(screen.getByText("พัง ที่ step 2 จาก 3")).toBeTruthy();
    expect(screen.getByText("หา element นี้บนหน้าเว็บไม่เจอ")).toBeTruthy();
    expect(page()).toContain("น่าจะเพราะ ชื่อหรือตำแหน่ง");
    expect(page()).toContain("2. คลิกปุ่ม ซื้อ");
    await user.click(await button("แก้ step นี้"));
    await screen.findByText("Step 2");
    expect(
      (await screen.findByLabelText<HTMLInputElement>("ชื่อที่เห็น")).value,
    ).toBe("ซื้อ");
  });

  it("opens the picture taken at the failure", async () => {
    const { user } = await openResult({
      tests: [failing({ kind: "blocked" }, { screenshots: [picture] })],
    });
    await user.click(await button("Storage"));
    expect(screen.queryByRole("img", { name: "ภาพตอนพัง" })).toBeNull();
    await user.click(await button("ดูภาพตอนพัง"));
    const shot = screen.getByRole<HTMLImageElement>("img", {
      name: "ภาพตอนพัง",
    });
    expect(shot.src).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/files\/\w+\/assets\/a%20b\/1\.png$/,
    );
    await user.click(shot);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole<HTMLImageElement>("img").src).toBe(
      shot.src,
    );
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    ["severalFound", { actual: "3" }, "เจอ 3 element ที่ตรงกัน"],
    ["stillVisible", {}, "ยังเห็นอยู่ ทั้งที่ควรหายไปแล้ว"],
    ["text", { expected: "ก", actual: "ข" }, "ข้อความไม่ตรงคาดว่ากเจอข"],
    ["value", { expected: "ก", actual: "" }, "ค่าในช่องไม่ตรง"],
    ["count", { expected: "3", actual: "2" }, "จำนวนรายการไม่ตรง"],
    ["url", { expected: "/a", actual: "/b" }, "อยู่คนละหน้า"],
    ["timeout", {}, "ใช้เวลานานเกินที่ตั้งไว้"],
  ] as const)("explains %s", async (kind, values, text) => {
    await openResult({ tests: [failing({ kind, ...values })] });
    expect(page().replace("กับที่คาดไว้", "")).toContain(text);
    expect(page()).toContain("น่าจะเพราะ");
    expect(await button("แก้ step นี้")).toBeTruthy();
  });

  it("shows the stored values when one of them is wrong", async () => {
    const { user } = await openResult({
      tests: [
        failing(
          { kind: "storage", expected: "1" },
          {
            storage: {
              origin: "https://shop.example.com",
              changes: [
                {
                  type: "localStorage",
                  key: "cart_id",
                  change: "added",
                  value: "9",
                },
              ],
            },
          },
        ),
      ],
    });
    expect(page()).toContain("คาดว่า1เจอไม่มีค่า");
    await user.click(await button("ดูค่า storage"));
    expect(
      screen.getByRole("region", { name: "localStorage" }).textContent,
    ).toContain("cart_id9ใหม่ใน step นี้");
  });

  it("leads to the settings when the site is down", async () => {
    const { user } = await openResult({
      tests: [failing({ kind: "unreachable", expected: "https://x.example/" })],
    });
    await user.click(await button("ตรวจ URL ใน Settings"));
    await screen.findByRole("heading", { level: 1, name: "ตั้งค่า" });
  });

  it("names every locator it tried in the language of the app", async () => {
    const expected = 'button "Buy" หรือ css "#buy"';
    await openResult(
      { tests: [failing({ kind: "notFound", expected })] },
      { language: "en" },
    );
    expect(page()).toContain('button "Buy" or css "#buy"');
    expect(page()).not.toContain("หรือ");
  });

  it("shows the engine's words when the kind is unknown", async () => {
    await openResult(
      {
        tests: [
          failing(undefined, {
            step: { unknown: 1 },
            description: "a step of tomorrow",
            calls: [{ flow: "pay", name: "pay", file, line: 4, column: 5 }],
          }),
        ],
      },
      { language: "en" },
    );
    expect(screen.getByText("Failed at step 2 of 3")).toBeTruthy();
    expect(page()).toContain("2. a step of tomorrow");
    expect(page()).not.toContain("Likely cause");
  });

  it("shows where a TypeScript test broke outside a step", async () => {
    await openResult({
      tests: [
        failing(
          undefined,
          {},
          {
            steps: [step()],
            error: "boom",
            errorAt: { file, line: 9, column: 2 },
          },
        ),
      ],
    });
    expect(screen.getByText("พังนอก step")).toBeTruthy();
    expect(screen.getByText("boom")).toBeTruthy();
    expect(screen.getByText(`${file}:9:2`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "แก้ step นี้" })).toBeNull();
  });
});

describe("a passed test", () => {
  it.each([
    ["on-failure", 'วิดีโอไม่ถูกเก็บเพราะตั้งค่าเป็น "เฉพาะตอนพัง"'],
    ["off", 'วิดีโอไม่ถูกเก็บเพราะตั้งค่าเป็น "ไม่เก็บ"'],
  ] as const)("says why there is no video with %s", async (video, text) => {
    await openResult({ tests: [test()], capture: { video } });
    expect(screen.getByText("ผ่านทุก step")).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("plays the video from the engine, and tells about the retry", async () => {
    const attempt = { startedAt, durationMs: 1 };
    await openResult({
      capture: { video: "always" },
      tests: [
        test({
          video: { path: "assets/v.mp4" },
          flaky: true,
          attempts: [
            { ...attempt, status: "failed", error: "ครั้งแรกพัง" },
            { ...attempt, status: "passed" },
          ],
          session: { flow: "login", state: "reused" },
        }),
      ],
    });
    expect(screen.getByText("ผ่านในรอบที่ 2")).toBeTruthy();
    expect(page()).toContain("ครั้งแรกพัง");
    expect(page()).toContain("login");
    const video = screen.getByLabelText<HTMLVideoElement>("Video", {
      selector: "video",
    });
    expect(video.src).toMatch(/\/files\/\w+\/assets\/v\.mp4$/);
  });

  it("says when the run was stopped", async () => {
    await openResult({ tests: [test({ status: "failed", stopped: true })] });
    expect(page()).toContain("มีผลเฉพาะ step ที่ทำไปก่อนกดหยุด");
  });
});

describe("the files of a run", () => {
  const har = "assets/network.har";
  const network = {
    har,
    script: "assets/network.js",
    requests: 0,
    failed: 0,
    bytes: 0,
  };
  const emptyHar = JSON.stringify({
    log: {
      version: "1.2",
      creator: { name: "probevia", version: "1" },
      pages: [],
      entries: [],
    },
  });

  it("reads the network, and saves it as a file", async () => {
    const { user, calls, path, folder } = await openResult({
      tests: [failing({ kind: "timeout" }, {}, { network })],
      files: { [har]: emptyHar },
    });
    await user.click(await button("ดู network"));
    await screen.findByText(/0 จาก 0 request/);
    const [header, panel] = screen.getAllByRole("button", { name: "Save HAR" });
    await user.click(header as HTMLElement);
    expect(calls.fileNames).toHaveLength(1);
    expect(calls.fileNames[0]).toMatch(/^cart-.*\.har$/);
    calls.saveTo = join(path, "mine.har");
    await user.click(panel as HTMLElement);
    await waitFor(async () =>
      expect(await readFile(join(path, "mine.har"), "utf8")).toBe(emptyHar),
    );
    await screen.findByText("บันทึกไฟล์ HAR แล้วที่");
    await user.click(await button(join(path, "mine.har")));
    expect(calls.shown).toEqual([join(path, "mine.har")]);
    await user.click(await button("ดูรายงาน"));
    expect(calls.reports).toEqual([join(folder, "report.html")]);
  });

  it("says when the network file is gone", async () => {
    const { user, servers } = await openResult({ tests: [test({ network })] });
    await user.click(await button("Network"));
    await screen.findByText(/network\.js/);
    expect(servers).toHaveLength(1);
  });

  it("shows a downloaded file in its folder", async () => {
    const downloads = [{ name: "a.csv", path: "assets/a.csv", size: 3 }];
    const { user, calls, folder } = await openResult({
      tests: [test({ steps: [step({ downloads })] })],
    });
    await user.click(screen.getByRole("link", { name: /a\.csv/ }));
    await waitFor(() =>
      expect(calls.shown).toEqual([join(folder, "assets", "a.csv")]),
    );
  });
});

describe("saving pictures, the video and the report", () => {
  const media = {
    "assets/a b/1.png": "picture",
    "assets/a b/video.mp4": "video",
  };
  const filmed = test({
    video: { path: "assets/a b/video.mp4" },
    steps: [step({ screenshots: [picture] }), step()],
  });

  it("saves where the user says, then shows the file", async () => {
    const { user, calls, path } = await openResult({
      tests: [filmed],
      files: media,
    });
    await user.click(await button("ดาวน์โหลดภาพนี้"));
    expect(calls.fileNames).toEqual(["cart-run-step-1.png"]);
    await button("ดาวน์โหลดภาพนี้");
    calls.saveTo = join(path, "one.png");
    await user.click(await button("ดาวน์โหลดภาพนี้"));
    await user.click(await button("บันทึกแล้ว: one.png"));
    expect(calls.shown).toEqual([join(path, "one.png")]);
    expect(await readFile(join(path, "one.png"), "utf8")).toBe("picture");
    calls.saveTo = join(path, "film.mp4");
    await user.click(await button("ดาวน์โหลดวิดีโอ"));
    await button("บันทึกแล้ว: film.mp4");
    expect(await readFile(join(path, "film.mp4"), "utf8")).toBe("video");
    calls.saveTo = join(path, "all.zip");
    await user.click(await button("ดาวน์โหลดภาพและวิดีโอ (.zip)"));
    await button("บันทึกแล้ว: all.zip");
    calls.saveTo = join(path, "report.zip");
    await user.click(await button("Export รายงาน HTML"));
    await button("บันทึกแล้ว: report.zip");
    expect(calls.fileNames.slice(-3)).toEqual([
      "cart-run.mp4",
      "cart-run-media.zip",
      expect.stringMatching(/^cart-run-2026-12-2\d-report\.zip$/),
    ]);
  });

  it("hides what the run does not have, and explains a missing file", async () => {
    const { user, calls, path } = await openResult(
      { tests: [test({ steps: [step({ screenshots: [picture] })] })] },
      { language: "en" },
    );
    await button("Download all pictures (.zip)");
    expect(screen.queryByRole("button", { name: /video/ })).toBeNull();
    calls.saveTo = join(path, "one.png");
    await user.click(await button("Download this picture"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("was not found");
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await button("Download this picture");
  });
});

describe("several tests and runs", () => {
  it("starts with a failed test, and shows another when picked", async () => {
    const other = test({ name: "ค้นหา", browser: "firefox" });
    const stopped = test({ name: "ค้าง", status: "failed", stopped: true });
    const path = await savedRuns([
      { tests: [other, failing({ kind: "timeout" }), stopped] },
    ]);
    const { user } = await openApp({ projects: [path] });
    await user.click(nav("ผลการรัน"));
    await user.click(await screen.findByRole("button", { name: /^ค้นหา/ }));
    await screen.findByRole("heading", { level: 1, name: "ตะกร้า" });
    const list = screen.getByRole("list", { name: "เทสต์ในรอบนี้" });
    await user.click(within(list).getByRole("button", { name: /ค้นหา/ }));
    await screen.findByRole("heading", { level: 1, name: "ค้นหา" });
    expect(screen.getByText("ผ่านทุก step")).toBeTruthy();
  });

  it("filters the runs, and deletes old ones", async () => {
    const path = await savedRuns([
      { tests: [test()] },
      { tests: [test({ status: "failed", stopped: true })] },
      { tests: [failing({ kind: "timeout" })] },
    ]);
    const { user } = await openApp({ projects: [path] });
    await user.click(nav("ผลการรัน"));
    await screen.findByText("3 ครั้ง");
    const table = () => screen.getByRole("table");
    expect(table().textContent).toContain("dev · Chromium");
    await pick(user, "ผล", "พัง");
    await screen.findByText("2 ครั้ง");
    await pick(user, "Environment", "dev");
    fireEvent.change(screen.getByLabelText("ตั้งแต่"), {
      target: { value: "2026-12-25" },
    });
    await screen.findByText("ไม่มีการรันที่ตรงกับตัวกรอง");
    await user.click(await button("ล้างตัวกรอง"));
    await screen.findByText("3 ครั้ง");
    fireEvent.change(screen.getByLabelText("ถึง"), {
      target: { value: "2026-12-24" },
    });
    await waitFor(() =>
      expect(within(table()).getAllByRole("row")).toHaveLength(4),
    );
    await user.click(await button("ล้างตัวกรอง"));
    await user.click(await button("ลบผลเก่า"));
    await pick(user, "ลบผลที่", "ทั้งหมด");
    await user.click(await button("ลบ 3 ครั้ง"));
    await screen.findByText("ยังไม่เคยรันเทสต์ในโปรเจกต์นี้");
    expect(await readdir(join(path, "probevia-results"))).not.toContain(id(1));
  });

  it("brings more runs as the list goes down", async () => {
    const path = await savedRuns(
      Array.from({ length: 51 }, () => ({ tests: [test()] })),
    );
    const { user } = await openApp({ projects: [path] });
    await user.click(nav("ผลการรัน"));
    await screen.findByText("51 ครั้ง");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
      51,
    );
    const more = () => screen.queryByRole("button", { name: "แสดงเพิ่ม" });
    await waitFor(
      async () => {
        const shown = more();
        if (shown) await user.click(shown);
        expect(screen.getByRole<HTMLTableElement>("table").rows).toHaveLength(
          52,
        );
      },
      { timeout: 15_000 },
    );
    expect(more()).toBeNull();
  });

  it("goes through the last runs of the test", async () => {
    const path = await savedRuns([
      { tests: [test()] },
      { tests: [test({ status: "failed", stopped: true })] },
      { tests: [failing({ kind: "timeout" })] },
    ]);
    const { user } = await openApp({ projects: [path] });
    await user.click(nav("ผลการรัน"));
    const [latest] = await screen.findAllByRole("button", { name: /^ตะกร้า/ });
    await user.click(latest as HTMLElement);
    const history = await screen.findByRole("region", {
      name: "ประวัติ 3 ครั้งล่าสุด",
    });
    expect(history.textContent).toContain("ผ่าน 1 ครั้ง พัง 1 ครั้ง");
    const runs = within(history).getAllByRole("button");
    expect(runs.map((run) => run.ariaLabel?.split(" ")[0])).toEqual([
      "ผ่าน",
      "หยุดก่อนจบ",
      "พัง",
    ]);
    expect(runs[2]?.getAttribute("aria-current")).toBe("true");
    await user.click(runs[0] as HTMLElement);
    await screen.findByText("ผ่านทุก step");
    await user.click(
      within(screen.getByRole("main")).getByRole("button", {
        name: "ผลการรัน",
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "ผลการรัน" });
  });

  it("runs the test again, then opens its result", async () => {
    const { user } = await openResult({ tests: [failing({ kind: "url" })] });
    await user.click(await button("รันอีกครั้ง"));
    await user.click(await button("ดูผลละเอียด"));
    await screen.findByText("ผ่านทุก step");
    await screen.findByText("ประวัติ 2 ครั้งล่าสุด");
    await user.click(await button("แก้เทสต์"));
    await screen.findByText("Step 1");
  });

  it("copes with a run that has no tests or is gone", async () => {
    const path = await savedRuns([{ tests: [] }]);
    const { user } = await openApp({ projects: [path] });
    await user.click(nav("ผลการรัน"));
    const main = screen.getByRole("main");
    await waitFor(() =>
      expect(within(main).getAllByRole("row")).toHaveLength(2),
    );
    await user.click(
      within(within(main).getByRole("table")).getByRole("button"),
    );
    await screen.findByText("ไม่มีเทสต์นี้ในรอบนี้");
  });
});

describe("a step that used a spare locator", () => {
  const spared = (extra: Partial<StepReport>, fallback: object[]) =>
    step({
      step: { click: { role: "button", name: "ซื้อ", fallback } },
      line: 4,
      usedFallback: 'css "#buy"',
      ...extra,
    });
  const content = `name: ตะกร้า
variables: { id: buy }
steps:
  - click: { role: button, name: ซื้อ, fallback: [{ testId: b }, { css: "#buy" }] } # ปุ่มใหญ่
  - click: { role: button, name: ซื้อ, fallback: [{ css: "#\${id}" }] }
  - expect: { css: h1, text: ครบ, fallback: [{ text: ครบ }] }
  - goto: /
`;
  const spares = [{ testId: "b" }, { css: "#buy" }];

  async function openSpared(steps: StepReport[], written = content) {
    const path = await savedRuns([{ tests: [test({ steps })] }]);
    await writeFile(join(path, file), written);
    const app = await openApp({ projects: [path] });
    await app.user.click(nav("ผลการรัน"));
    await app.user.click(await screen.findByRole("button", { name: /^ตะกร้า/ }));
    const rows = async () =>
      within(
        await screen.findByRole("list", {
          name: "locator หลักหาไม่เจอ ใช้ตัวสำรองแทน",
        }),
      ).getAllByRole("listitem");
    return { ...app, path, rows };
  }

  it("makes the spare the main one in the file", async () => {
    const { user, path, rows } = await openSpared([
      spared({}, spares),
      spared({ line: 5 }, [{ css: "#buy" }]),
    ]);
    const swap = async (index: number) => {
      const row = (await rows())[index] as HTMLElement;
      await user.click(
        await within(row).findByRole("button", { name: "ใช้เป็นตัวหลัก" }),
      );
      await waitFor(() =>
        expect(screen.getAllByText("เป็นตัวหลักแล้ว")).toHaveLength(index + 1),
      );
    };
    await swap(0);
    await swap(1);
    const saved = await readFile(join(path, file), "utf8");
    expect(saved).toContain("# ปุ่มใหญ่");
    const { steps } = parseTest(file, saved).test;
    expect(steps[0]).toEqual({
      click: {
        css: "#buy",
        fallback: [{ role: "button", name: "ซื้อ" }, { testId: "b" }],
      },
    });
    expect(steps[1]).toEqual({
      click: {
        css: `#\${id}`,
        fallback: [{ role: "button", name: "ซื้อ" }],
      },
    });
  });

  it("says why it cannot swap", async () => {
    const { rows } = await openSpared([
      spared({ file: "flows/login.flow.yaml" }, spares),
      spared({ line: 7 }, spares),
      spared({ usedFallback: 'testId "other"' }, [{ testId: "other" }]),
      spared(
        {
          line: 6,
          usedFallback: 'text "ครบ"',
          step: {
            expect: { css: "h1", text: "ครบ", fallback: [{ text: "ครบ" }] },
          },
        },
        [],
      ),
    ]);
    await screen.findByText(/อยู่ใน flows\/login.flow.yaml/);
    const texts = (await rows()).map(({ textContent }) => textContent);
    expect(texts[1]).toContain("step นี้ถูกแก้หลังการรัน");
    expect(texts[2]).toContain("step นี้ถูกแก้หลังการรัน");
    expect(texts[3]).toContain("หาจากข้อความไม่ได้");
    expect(screen.queryByRole("button", { name: "ใช้เป็นตัวหลัก" })).toBeNull();
  });

  it("waits until edited steps are saved", async () => {
    const { user, rows } = await openSpared([spared({}, spares)]);
    await rows();
    await user.click(await button("แก้เทสต์"));
    await user.click(await button("ลบ step 4"));
    await user.click(nav("ผลการรัน"));
    await user.click(await screen.findByRole("button", { name: /^ตะกร้า/ }));
    const swap = await screen.findByRole<HTMLButtonElement>("button", {
      name: "ใช้เป็นตัวหลัก",
    });
    expect(swap.disabled).toBe(true);
  });
});

describe("the reason of a failed check", () => {
  const typed = step({
    step: { type: { into: { placeholder: "ค้นหาสินค้า" }, text: "หูฟัง" } },
  });
  const check = (text: string | { contains: string } | { equals: string }) =>
    step({
      step: { expect: { css: ".name", text } },
      line: 4,
      status: "failed",
      error: "คาดว่ามีคำว่า",
      problem: { kind: "text", expected: "หูฟัง", actual: "สายชาร์จ USB-C" },
    });
  const failed = (steps: StepReport[], extra: Partial<TestReport> = {}) => ({
    tests: [test({ status: "failed", error: "พัง", steps, ...extra })],
  });

  it("names the missing word, the data row and the search", async () => {
    const row = { number: 2, label: "หูฟัง", file: "data/a.csv", line: 3 };
    await openResult(
      failed([step(), typed, check({ contains: "หูฟัง" })], { row }),
    );
    expect(screen.getByText('ข้อความที่ตรวจไม่มีคำว่า "หูฟัง"')).toBeTruthy();
    expect(page()).toContain("สายชาร์จ USB-C");
    expect(page()).toContain('ผลค้นหาของ "หูฟัง" อาจเปลี่ยนไป');
    await button("ตรวจข้อมูลทดสอบแถวที่ 2");
    await button("เปิด Inspector ที่หน้านี้");
  });

  it("says the same in English", async () => {
    await openResult(failed([typed, check({ equals: "หูฟัง" })]), {
      language: "en",
    });
    expect(screen.getByText('The checked text is not "หูฟัง"')).toBeTruthy();
    expect(page()).toContain('The search ranking for "หูฟัง" may have changed');
    await button("Open Inspector on this page");
  });

  it("does not blame a search from a page left behind", async () => {
    await openResult(failed([typed, step(), check("หูฟัง")]));
    expect(screen.getByText('ข้อความที่ตรวจไม่ใช่ "หูฟัง"')).toBeTruthy();
    expect(page()).toContain("ค่าที่ตรวจใน step เก่าไปแล้ว");
  });

  it("does not blame an empty search or another field", async () => {
    const field = (into: { label: string }, text: string) =>
      step({ step: { type: { into, text } } });
    await openResult(
      failed([
        field({ label: "ชื่อ" }, "แอน"),
        field({ label: "ค้นหา" }, ""),
        check("หูฟัง"),
      ]),
    );
    expect(page()).not.toContain("การจัดลำดับ");
  });
});

describe("the Inspector at a failed step", () => {
  const openInspector = async (
    run: Saved,
    execute: (step: Step) => Promise<void> = async () => {},
  ) => {
    const watched = watchedDriver();
    const { driver } = watched;
    const app = await openResult(run, {
      driver: {
        ...driver,
        watch: async (options) => ({
          ...(await driver.watch(options)),
          execute: async (step) => {
            watched.executed.push(step);
            await execute(step);
          },
        }),
      },
    });
    await app.user.click(await button("เปิด Inspector ที่หน้านี้"));
    await screen.findByRole("region", { name: "รันทีละ step" });
    await waitFor(() => expect(watched.modes).toEqual(["pick"]));
    return { ...app, ...watched };
  };

  it("does the steps before it, then lets the user point", async () => {
    const { executed, events, user } = await openInspector({
      tests: [failing({ kind: "notFound" })],
    });
    expect(executed).toEqual([{ goto: "/" }]);
    act(() => events().picked(picked()));
    await user.click(await button("ใช้กับ step 2 แทนของเดิม"));
    await screen.findByText("ยังไม่บันทึก");
  });

  it("runs to the failure for a step inside reusable steps", async () => {
    const calls = [{ flow: "pay", name: "จ่าย", file, line: 4, column: 5 }];
    const { executed } = await openInspector(
      {
        tests: [
          failing({ kind: "notFound" }, { calls, file: "flows/pay.flow.yaml" }),
        ],
      },
      async (step) => {
        if ("click" in step) throw new Error("หา element ไม่เจอ");
      },
    );
    expect(executed).toHaveLength(2);
    await screen.findByText("step นี้พัง");
  });

  it("is not offered when no page opened", async () => {
    await openResult({ tests: [failing({ kind: "unreachable" })] });
    await button("ตรวจ URL ใน Settings");
    expect(
      screen.queryByRole("button", { name: "เปิด Inspector ที่หน้านี้" }),
    ).toBeNull();
  });
});
