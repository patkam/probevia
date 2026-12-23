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
  capture: { screenshots: "on-failure" },
  tests,
  ...extra,
});
