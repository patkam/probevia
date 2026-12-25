import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { create } from "xmlbuilder2";
import { toJunitXml } from "../src/index.js";
import {
  failedTest,
  failedTwice,
  flakyTest,
  results,
  step,
  test,
  testWithFlows,
} from "./sample.js";

const xsd = resolve(import.meta.dirname, "fixtures/jenkins-junit-10.xsd");
const hasXmllint = spawnSync("xmllint", ["--version"]).status === 0;

const chromium = test();
const firefox = test({ browser: "firefox" });
const xml = toJunitXml(
  results([chromium, firefox, failedTest]),
  "probevia-results/run-1",
);

it("has one suite per file and one case per browser", () => {
  const { testsuites } = create(xml).toObject() as Record<string, never>;
  expect(testsuites).toMatchObject({
    "@name": "ร้านตัวอย่าง",
    "@tests": "3",
    "@failures": "1",
    testsuite: [
      {
        "@name": "tests/search.probe.yaml",
        "@tests": "2",
        "@failures": "0",
        "@time": "2.468",
        "@timestamp": "2026-12-23T07:10:23",
        testcase: [
          { "@name": "ค้นหาสินค้า [chromium]", "@time": "1.234" },
          { "@name": "ค้นหาสินค้า [firefox]" },
        ],
      },
      {
        testcase: {
          "@name": "ตะกร้า [firefox]",
          failure: {
            "@message": 'คาดว่า <b> แต่เจอ "&"',
            "#": 'step 2: click #a\nคาดว่า <b> แต่เจอ "&"\ntests/cart.probe.yaml:4:5',
          },
          "system-out":
            "[[ATTACHMENT|probevia-results/run-1/assets/01-cart #1-firefox/02-failed.png]]",
        },
      },
    ],
  });
});

it("reports a failure outside a step, without characters XML forbids", () => {
  const broken = test({
    status: "failed",
    error: "\u001b[31mno browser\u001b[0m",
    steps: [],
  });
  const text = toJunitXml(results([broken], { project: undefined }), "run");
  expect(text).toContain('<testsuites name="probevia"');
  expect(text).toContain(">[31mno browser[0m</failure>");
  const unexplained = test({ status: "failed", steps: [step("a")] });
  expect(toJunitXml(results([unexplained]), "run")).toContain("<failure");
});

it("attaches the files that a step downloaded", () => {
  const downloads = [
    { name: "a.csv", path: "assets/downloads/a.csv", size: 1 },
  ];
  const downloaded = test({ steps: [step("download", { downloads })] });
  expect(toJunitXml(results([downloaded]), "run")).toContain(
    "[[ATTACHMENT|run/assets/downloads/a.csv]]",
  );
});

it("points at an error in the code of a TypeScript test", () => {
  const errorAt = { file: "tests/a.probe.ts", line: 3, column: 9 };
  const broken = test({ status: "failed", error: "boom", errorAt, steps: [] });
  expect(toJunitXml(results([broken]), "run")).toContain(
    ">boom\ntests/a.probe.ts:3:9</failure>",
  );
});

it("says when the step that failed was in a hook", () => {
  const steps = [
    step("goto /", { phase: "beforeEach", status: "failed", error: "no" }),
  ];
  const broken = test({ status: "failed", error: "no", steps });
  expect(toJunitXml(results([broken]), "run")).toContain(
    "step 1 (ก่อน test): goto /",
  );
});

const retried = toJunitXml(results([flakyTest, failedTwice]), "run");

it("marks a flaky test, which still counts as passed", () => {
  const { testsuites } = create(retried).toObject() as Record<string, never>;
  expect(testsuites).toMatchObject({
    "@failures": "1",
    testsuite: [
      {
        "@failures": "0",
        testcase: {
          flakyFailure: {
            "@message": "ปุ่มหาย",
            "#": "ปุ่มหาย\ntests/search.probe.yaml:7:5",
          },
        },
      },
      {
        testcase: {
          failure: expect.anything(),
          rerunFailure: { "@message": "ปุ่มหาย" },
        },
      },
    ],
  });
});

it("points into the flow that failed, and at each use step", () => {
  expect(toJunitXml(results([testWithFlows(true)]), "run")).toContain(
    [
      "step 2: type a",
      "ไม่พบช่อง",
      "flows/fill.flow.yaml:3:5",
      "เรียกจาก flows/login.flow.yaml:7:5 (use fill)",
      "เรียกจาก tests/pay.probe.yaml:4:5 (use login)",
    ].join("\n"),
  );
});

it("gives the path of each file from where the run started", () => {
  const text = toJunitXml(results([test()]), "run", (file) => `shop/${file}`);
  expect(text).toContain('file="shop/tests/search.probe.yaml"');
});

it.runIf(hasXmllint).each([
  ["a plain run", xml],
  ["a run with retries", retried],
])("passes the schema that Jenkins uses, for %s", (_name, xml) => {
  const { status, stderr } = spawnSync(
    "xmllint",
    ["--noout", "--schema", xsd, "-"],
    { input: xml, encoding: "utf8" },
  );
  expect(status, stderr).toBe(0);
});

it("names the row of the test data, and says where to check it", () => {
  const row = { number: 2, label: "หูฟัง", file: "data/a.csv", line: 3 };
  const text = toJunitXml(results([{ ...failedTest, row }]), "run");
  expect(text).toContain('name="ตะกร้า · แถวที่ 2: หูฟัง [firefox]"');
  expect(text).toContain("ตรวจข้อมูลทดสอบแถวที่ 2 ที่ data/a.csv:3");
});

it("lists the mocks that a test used", () => {
  const request = { method: "POST", url: "https://api.example.com/login" };
  const mocked = test({
    mockvia: {
      applied: [{ preset: "down" }, { route: "a", response: "b" }],
      requests: [
        { ...request, mock: "a", by: "override", response: "b", status: 500 },
        { ...request, mock: "a", by: "none" },
        { ...request, by: "none" },
      ],
    },
  });
  const { testsuites } = create(
    toJunitXml(results([mocked]), "probevia-results/run-1"),
  ).toObject() as unknown as {
    testsuites: { testsuite: { testcase: { "system-out": string } } };
  };
  expect(testsuites.testsuite.testcase["system-out"].split("\n")).toEqual([
    "mock preset down",
    "mock a → b",
    "POST https://api.example.com/login → a/b 500",
    "POST https://api.example.com/login → a/none",
    "POST https://api.example.com/login → none",
  ]);
});
