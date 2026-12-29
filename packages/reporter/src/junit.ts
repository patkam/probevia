import { rowTitle } from "@probevia/core";
import type { Results, TestReport } from "@probevia/schema";
import { create } from "xmlbuilder2";

const seconds = (ms: number) => (ms / 1000).toFixed(3);

const phaseNames = { beforeEach: "ก่อน test", afterEach: "หลัง test" };

function groupByFile(tests: readonly TestReport[]): Map<string, TestReport[]> {
  const groups = new Map<string, TestReport[]>();
  for (const test of tests) {
    groups.set(test.file, [...(groups.get(test.file) ?? []), test]);
  }
  return groups;
}

function countsOf(tests: readonly TestReport[]) {
  const total = tests.reduce((sum, { durationMs }) => sum + durationMs, 0);
  return {
    tests: tests.length,
    failures: tests.filter(({ status }) => status === "failed").length,
    errors: 0,
    time: seconds(total),
  };
}

const titleOf = ({ name, row }: TestReport) =>
  row ? `${name} · ${rowTitle(row)}` : name;

function placeOf(errorAt: TestReport["errorAt"]): string | undefined {
  return errorAt && `${errorAt.file}:${errorAt.line}:${errorAt.column}`;
}

function describeFailure(test: TestReport): string {
  const { row } = test;
  return row
    ? `${describeProblem(test)}\nตรวจข้อมูลทดสอบแถวที่ ${row.number} ที่ ${row.file}:${row.line}`
    : describeProblem(test);
}

function describeProblem({ file, steps, error, errorAt }: TestReport): string {
  const index = steps.findIndex(({ status }) => status === "failed");
  const step = steps[index];
  if (!step) {
    return [error, placeOf(errorAt)].filter(Boolean).join("\n");
  }
  return [
    `step ${index + 1}${step.phase ? ` (${phaseNames[step.phase]})` : ""}: ${step.description}`,
    step.error,
    `${step.file ?? file}:${step.line}:${step.column}`,
    ...(step.calls ?? [])
      .toReversed()
      .map(
        (call) =>
          `เรียกจาก ${call.file}:${call.line}:${call.column} (use ${call.flow})`,
      ),
  ].join("\n");
}

function mockSummary({ mockvia }: TestReport): string[] {
  if (!mockvia) return [];
  const { applied, requests } = mockvia;
  return [
    ...applied.map((mock) =>
      "preset" in mock
        ? `mock preset ${mock.preset}`
        : `mock ${mock.route} → ${mock.response}`,
    ),
    ...requests.map(({ method, url, mock, by, response, status }) =>
      `${method} ${url} → ${mock ? `${mock}/${response ?? by}` : by} ${status ?? ""}`.trimEnd(),
    ),
  ];
}

function attachmentsOf(test: TestReport, runPath: string): string[] {
  return test.steps
    .flatMap(({ screenshots, downloads = [] }) => [
      ...screenshots,
      ...downloads,
    ])
    .map(({ path }) => `[[ATTACHMENT|${runPath}/${path}]]`);
}

export function toJunitXml(
  results: Results,
  runPath: string,
  pathOf = (file: string) => file,
): string {
  const document = create({
    version: "1.0",
    encoding: "UTF-8",
    invalidCharReplacement: "",
  });
  const root = document.ele("testsuites", {
    name: results.project ?? "probevia",
    ...countsOf(results.tests),
  });
  for (const [file, tests] of groupByFile(results.tests)) {
    const suite = root.ele("testsuite", {
      name: file,
      file: pathOf(file),
      ...countsOf(tests),
      skipped: 0,
      timestamp: tests[0]?.startedAt.slice(0, 19),
    });
    for (const test of tests) {
      const testcase = suite.ele("testcase", {
        name: `${titleOf(test)} [${test.browser}]`,
        classname: file,
        time: seconds(test.durationMs),
      });
      if (test.status === "failed") {
        testcase
          .ele("failure", { type: "failure", message: test.error ?? "" })
          .txt(describeFailure(test));
      }
      const earlier = (test.attempts ?? []).slice(0, -1);
      for (const { error = "", errorAt } of earlier) {
        testcase
          .ele(test.flaky ? "flakyFailure" : "rerunFailure", {
            type: "failure",
            message: error,
          })
          .txt([error, placeOf(errorAt)].filter(Boolean).join("\n"));
      }
      const output = [...mockSummary(test), ...attachmentsOf(test, runPath)];
      if (output.length > 0) {
        testcase.ele("system-out").txt(output.join("\n"));
      }
    }
  }
  return `${document.end({ prettyPrint: true })}\n`;
}
