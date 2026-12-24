import { readdirSync, readFileSync } from "node:fs";
import { Ajv } from "ajv";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  configJsonSchema,
  configSchema,
  durationSchema,
  flowFileJsonSchema,
  flowFileSchema,
  isEnabled,
  outcomeOf,
  resultsJsonSchema,
  resultsSchema,
  settingsSchema,
  stepNameOf,
  stepNames,
  stepSchema,
  type TestFile,
  testFileJsonSchema,
  testFileSchema,
} from "../src/index.js";

const shop = new URL("../../../examples/shop/", import.meta.url);
const read = (path: string) => parse(readFileSync(new URL(path, shop), "utf8"));
const tests = readdirSync(new URL("tests/", shop)).map(
  (file) => [file, read(`tests/${file}`)] as const,
);

const ajv = new Ajv({ allowUnionTypes: true });
const validTest = ajv.compile(testFileJsonSchema());
const validFlow = ajv.compile(flowFileJsonSchema());
const validConfig = ajv.compile(configJsonSchema());

describe("examples", () => {
  it.each(tests)("%s passes zod and JSON Schema", (_file, content) => {
    expect(testFileSchema.safeParse(content).error).toBeUndefined();
    expect(validTest(content), JSON.stringify(validTest.errors)).toBe(true);
  });

  it("cover every step", () => {
    const used = tests.flatMap(([, content]) =>
      (content as TestFile).steps.map(stepNameOf),
    );
    expect(new Set(used)).toEqual(new Set(stepNames));
  });

  it("include reusable steps that pass zod and JSON Schema", () => {
    const flow = read("flows/login.flow.yaml");
    expect(flowFileSchema.safeParse(flow).error).toBeUndefined();
    expect(validFlow(flow), JSON.stringify(validFlow.errors)).toBe(true);
    const tagged = { ...flow, tags: ["a"] };
    expect(flowFileSchema.safeParse(tagged).success).toBe(false);
    expect(validFlow(tagged)).toBe(false);
  });

  it("include a config that passes zod and JSON Schema", () => {
    const config = read("probevia.config.yaml");
    expect(configSchema.safeParse(config).error).toBeUndefined();
    expect(validConfig(config), JSON.stringify(validConfig.errors)).toBe(true);
  });
});

describe("invalid files", () => {
  const withStep = (step: unknown) => ({ name: "x", steps: [step] });
  it.each([
    ["unknown step", withStep({ clik: { text: "a" } })],
    ["missing name", { steps: [{ goto: "/" }] }],
    ["no steps", { name: "x", steps: [] }],
    ["missing locator", withStep({ click: {} })],
    ["two locators", withStep({ click: { text: "a", css: "b" } })],
    ["two actions", withStep({ goto: "/", hover: { text: "a" } })],
    ["with outside use", withStep({ goto: "/", with: { a: "b" } })],
    ["bad timeout", withStep({ goto: "/", timeout: "5" })],
    ["no browsers", { ...withStep({ goto: "/" }), browsers: [] }],
    ["an empty hook", { ...withStep({ goto: "/" }), beforeEach: [] }],
    ["unknown browser", { ...withStep({ goto: "/" }), browsers: ["ie"] }],
    [
      "repeated browser",
      { ...withStep({ goto: "/" }), browsers: ["webkit", "webkit"] },
    ],
    [
      "a domain outside cookie",
      withStep({
        storage: {
          type: "localStorage",
          key: "a",
          value: "b",
          set: true,
          domain: "example.com",
        },
      }),
    ],
    ["a dialog without an answer", withStep({ dialog: { message: "a" } })],
    ["a tab before the first one", withStep({ tab: 0 })],
    ["a value without a name", withStep({ read: { from: { css: "a" } } })],
    ["storage without an action", withStep({ storage: { type: "cookie" } })],
  ])("%s is rejected by zod and JSON Schema", (_name, content) => {
    expect(testFileSchema.safeParse(content).success).toBe(false);
    expect(validTest(content)).toBe(false);
  });

  it("rejects a count without limits", () => {
    const step = { expect: { css: "a", count: {} } };
    expect(testFileSchema.safeParse(withStep(step)).success).toBe(false);
  });

  it.each([
    ["nothing to check", {}, "ต้องมี exists"],
    [
      "a check of a file that must not exist",
      { exists: false, sizeMin: 1 },
      "ใช้คู่",
    ],
    [
      "sizes the wrong way round",
      { sizeMin: 2, sizeMax: 1 },
      "sizeMin ต้องไม่เกิน",
    ],
  ])("rejects a file step with %s", (_name, checks, message) => {
    const step = { file: { path: "a.csv", expect: checks } };
    const { error } = testFileSchema.safeParse(withStep(step));
    expect(JSON.stringify(error?.issues)).toContain(message);
  });

  it.each([
    [
      "text in a dialog that is dismissed",
      { dialog: { answer: "dismiss", text: "a" } },
      "text ใช้ได้เมื่อ",
    ],
    [
      "a pattern that cannot be read",
      { read: { from: { css: "a" }, saveAs: "b", match: "(" } },
      "เขียนไม่ถูก",
    ],
  ])("rejects %s", (_name, step, message) => {
    const { error } = testFileSchema.safeParse(withStep(step));
    expect(JSON.stringify(error?.issues)).toContain(message);
  });

  it("rejects a config of another version", () => {
    expect(validConfig({ version: 2, name: "x" })).toBe(false);
  });
});

it.each([
  ["ผลขั้นต่ำ", true],
  ["keyword", true],
  ["_min_1", true],
  ["1a", false],
  ["a-b", false],
  ["มี ช่องว่าง", false],
])(
  "judges the variable name %s the same in zod and JSON Schema",
  (name, ok) => {
    const content = {
      name: "x",
      variables: { [name]: "1" },
      steps: [{ shell: { run: "x", saveAs: "a" } }],
    };
    expect(testFileSchema.safeParse(content).success).toBe(ok);
    expect(validTest(content)).toBe(ok);
    const saved = { name: "x", steps: [{ shell: { run: "x", saveAs: name } }] };
    expect(testFileSchema.safeParse(saved).success).toBe(ok);
    expect(validTest(saved)).toBe(ok);
  },
);

it("gives each JSON Schema a versioned id", () => {
  expect(testFileJsonSchema().$id).toBe("urn:probevia:schema:probe:v1");
  expect(flowFileJsonSchema().$id).toBe("urn:probevia:schema:flow:v1");
  expect(configJsonSchema().$id).toBe("urn:probevia:schema:config:v1");
});

it.each([
  [5, "ต้องมีหน่วย เช่น 5s หรือ 5ms"],
  [true, "ต้องเป็นแบบ 500ms, 5s หรือ 1m"],
  ["5", "ต้องเป็นแบบ 500ms, 5s หรือ 1m"],
])("explains the duration %s", (value, message) => {
  expect(durationSchema.safeParse(value).error?.issues[0]?.message).toBe(
    message,
  );
});

describe("results", () => {
  const valid = new Ajv({ validateFormats: false }).compile(
    resultsJsonSchema(),
  );
  const results = {
    version: 1,
    id: "20261223-141023-ab12cd",
    status: "passed",
    startedAt: "2026-12-23T07:10:23.000Z",
    durationMs: 10,
    capture: {
      screenshots: "off",
      video: "off",
      network: true,
      storage: true,
    },
    tests: [],
  };

  it("have a version, in zod and in JSON Schema", () => {
    expect(resultsSchema.safeParse(results).error).toBeUndefined();
    expect(valid(results), JSON.stringify(valid.errors)).toBe(true);
    const second = {
      ...results,
      version: 2,
      folder: "20261223-141023-ab12cd",
      source: "cli",
      git: { commit: "0f3c", branch: "main" },
    };
    expect(resultsSchema.safeParse(second).error).toBeUndefined();
    expect(valid(second), JSON.stringify(valid.errors)).toBe(true);
    const next = { ...results, version: 3 };
    expect(resultsSchema.safeParse(next).success).toBe(false);
    expect(valid(next)).toBe(false);
  });
});

it.each([
  ["1280x720", true],
  ["window", true],
  ["1281x720", false],
  ["720p", false],
])("accepts the video resolution %s: %s", (resolution, accepted) => {
  const parsed = settingsSchema.safeParse({ capture: { resolution } });
  expect(parsed.success).toBe(accepted);
  if (!accepted) {
    expect(parsed.error?.issues[0]?.message).toBe(
      "ต้องเป็น window หรือเลขคู่แบบ 1280x720",
    );
  }
});

it.each([
  [200, undefined, "ok"],
  [409, undefined, "failed"],
  [-1, "net::ERR_CONNECTION_REFUSED", "failed"],
  [-1, "net::ERR_ABORTED", "cancelled"],
  [-1, "NS_BINDING_ABORTED", "cancelled"],
  [-1, undefined, "pending"],
])("reads the outcome of status %s with %s", (status, failure, outcome) => {
  expect(
    outcomeOf({
      status,
      statusText: "",
      headers: [],
      cookies: [],
      content: { size: 0, mimeType: "" },
      redirectURL: "",
      bodySize: 0,
      ...(failure && { _failureText: failure }),
    }),
  ).toBe(outcome);
});

it("knows the name of a step and whether it is switched on", () => {
  const step = stepSchema.parse({ goto: "/", enabled: false });
  expect(stepNameOf(step)).toBe("goto");
  expect(isEnabled(step)).toBe(false);
  expect(isEnabled({ wait: "1s" })).toBe(true);
});
