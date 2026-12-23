import type { Results, StepReport, TestReport } from "@probevia/schema";

export const step = (
  description: string,
  extra: Partial<StepReport> = {},
): StepReport => ({
  description,
  line: 4,
  column: 5,
  status: "passed",
  durationMs: 12,
  screenshots: [],
  ...extra,
});

export const test = (extra: Partial<TestReport> = {}): TestReport => ({
  file: "tests/search.probe.yaml",
  name: "ค้นหาสินค้า",
  tags: ["smoke"],
  browser: "chromium",
  status: "passed",
  startedAt: "2026-12-23T07:10:23.456Z",
  durationMs: 1234,
  steps: [step("goto /")],
  ...extra,
});

export const failedTest = test({
  name: "ตะกร้า",
  file: "tests/cart.probe.yaml",
  browser: "firefox",
  status: "failed",
  error: 'คาดว่า <b> แต่เจอ "&"',
  steps: [
    step("goto /", { line: 3 }),
    step("click #a", {
      line: 4,
      status: "failed",
      error: 'คาดว่า <b> แต่เจอ "&"',
      usedFallback: 'css "#b"',
      screenshots: [
        {
          name: "failed",
          path: "assets/01-cart #1-firefox/02-failed.png",
          automatic: true,
        },
      ],
    }),
    step("press Enter", { line: 5, status: "skipped", durationMs: 0 }),
  ],
});

const earlier = {
  status: "failed",
  startedAt: "2026-12-23T07:10:23.456Z",
  durationMs: 600,
  error: "ปุ่มหาย",
  errorAt: { file: "tests/search.probe.yaml", line: 7, column: 5 },
} as const;
const last = { startedAt: "2026-12-23T07:10:24.100Z", durationMs: 634 };

export const flakyTest = test({
  flaky: true,
  attempts: [earlier, { ...last, status: "passed" }],
});

export const failedTwice = {
  ...failedTest,
  attempts: [earlier, { ...last, status: "failed" as const }],
};

const loginCall = {
  flow: "login",
  name: "เข้าสู่ระบบ",
  file: "tests/pay.probe.yaml",
  line: 4,
  column: 5,
};
const typeCall = {
  flow: "fill",
  name: "กรอกฟอร์ม",
  file: "flows/login.flow.yaml",
  line: 7,
  column: 5,
};
const inLogin = { file: "flows/login.flow.yaml", calls: [loginCall] };

export const testWithFlows = (failing: boolean) =>
  test({
    name: "จ่ายเงิน",
    file: "tests/pay.probe.yaml",
    status: failing ? "failed" : "passed",
    ...(failing ? { error: "ไม่พบช่อง" } : {}),
    steps: [
      step("goto /login", { ...inLogin, line: 6 }),
      step("type a", {
        file: "flows/fill.flow.yaml",
        line: 3,
        calls: [loginCall, typeCall],
        ...(failing ? { status: "failed", error: "ไม่พบช่อง" } : {}),
      }),
      step("goto /pay", {
        line: 5,
        status: failing ? "skipped" : "passed",
      }),
      step("goto /login", {
        ...inLogin,
        line: 6,
        calls: [{ ...loginCall, line: 6 }],
        status: failing ? "skipped" : "passed",
      }),
    ],
  });

export const results = (
  tests: TestReport[],
  extra: Partial<Results> = {},
): Results => ({
  version: 1,
  id: "20261223-141023-ab12cd",
  project: "ร้านตัวอย่าง",
  environment: "dev",
  status: tests.every(({ status }) => status === "passed")
    ? "passed"
    : "failed",
  startedAt: "2026-12-23T07:10:23.000Z",
  durationMs: 2500,
  capture: {
    screenshots: "on-failure",
    video: "on-failure",
    network: true,
    storage: true,
  },
  tests,
  ...extra,
});
