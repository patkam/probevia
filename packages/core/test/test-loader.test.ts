import { expect, it } from "vitest";
import { parseTest } from "../src/index.js";
import { failure } from "./helpers.js";

const steps = (text: string) => `name: x\nsteps:\n${text}\n`;

it("returns typed steps for a valid file", () => {
  const { test } = parseTest("a.probe.yaml", steps("  - goto: /"));
  expect(test).toEqual({ name: "x", steps: [{ goto: "/" }] });
});

it.each([
  [
    "unknown step",
    steps("  - clik: { text: a }"),
    3,
    5,
    'step "clik" ไม่รู้จัก หมายถึง "click" ใช่ไหม',
  ],
  [
    "unknown step without a match",
    steps("  - teleport: a"),
    3,
    5,
    'step "teleport" ไม่รู้จัก',
  ],
  [
    "unknown field",
    "name: x\ntag: [a]\nsteps:\n  - goto: /\n",
    2,
    1,
    'field "tag" ไม่รู้จัก หมายถึง "tags" ใช่ไหม',
  ],
  ["missing name", "steps:\n  - goto: /\n", 1, 1, 'ต้องมี field "name"'],
  ["missing steps", "name: x\n", 1, 1, 'ต้องมี field "steps"'],
  ["empty steps", "name: x\nsteps: []\n", 2, 8, '"steps" ต้องไม่ว่าง'],
  [
    "steps that are not a list",
    "name: x\nsteps: a\n",
    2,
    8,
    '"steps" ต้องเป็นรายการ (ขึ้นต้นแต่ละข้อด้วย -)',
  ],
  [
    "name that is a number",
    "name: 12\nsteps:\n  - goto: /\n",
    1,
    7,
    '"name" ต้องเป็นข้อความ ใส่เครื่องหมายคำพูดครอบ เช่น "12"',
  ],
  [
    "no locator",
    steps("  - click: {}"),
    3,
    12,
    "ต้องมี field ใดหนึ่งใน role, text, label, placeholder, testId, css",
  ],
  [
    "two locators",
    steps("  - click: { text: a, label: b }"),
    3,
    23,
    'field "label" ใช้ตรงนี้ไม่ได้',
  ],
  [
    "misspelled locator",
    steps("  - type:\n      into: { lable: a }\n      text: b"),
    4,
    15,
    'field "lable" ไม่รู้จัก หมายถึง "label" ใช่ไหม',
  ],
  [
    "missing text",
    steps("  - type: { into: { label: a } }"),
    3,
    11,
    'ต้องมี field "text"',
  ],
  [
    "two actions",
    steps("  - goto: /\n    click: { text: a }"),
    4,
    5,
    "หนึ่ง step มีได้คำสั่งเดียว แต่เจอ goto, click ให้แยกเป็นคนละ step",
  ],
  [
    "bare step name",
    steps("  - click"),
    3,
    5,
    "step ต้องมีชื่อและค่า เช่น click: ...",
  ],
  ["step that is a number", steps("  - 5"), 3, 5, "step ต้องมีชื่อและค่า"],
  ["empty step", steps("  - {}"), 3, 5, "step ต้องมีคำสั่งหนึ่งอย่าง เช่น click"],
  [
    "unknown step option",
    steps("  - goto: /\n    timout: 5s"),
    4,
    5,
    'field "timout" ใช้ใน step "goto" ไม่ได้ หมายถึง "timeout" ใช่ไหม',
  ],
  [
    "bad timeout",
    steps('  - goto: /\n    timeout: "5"'),
    4,
    14,
    '"timeout" ต้องเป็นแบบ 500ms, 5s หรือ 1m',
  ],
  ["numeric wait", steps("  - wait: 2"), 3, 11, "ต้องมีหน่วย เช่น 2s"],
  [
    "numeric timeout",
    steps("  - goto: /\n    timeout: 5"),
    4,
    14,
    "ต้องมีหน่วย เช่น 5s",
  ],
  [
    "desktop step",
    steps("  - launch: notepad.exe"),
    3,
    5,
    '"launch" ใช้กับแอป desktop',
  ],
  [
    "desktop locator",
    steps("  - click: { axRole: AXButton }"),
    3,
    14,
    '"axRole" ใช้กับแอป desktop',
  ],
  ["Ctrl key", steps("  - press: Ctrl+A"), 3, 12, "ControlOrMeta"],
  ["Cmd key", steps("  - press: { key: Shift+Cmd+A }"), 3, 19, "ControlOrMeta"],
  ["list where a value belongs", steps("  - wait: [5]"), 3, 11, "ค่านี้ใช้ไม่ได้"],
  ["empty value", steps("  - goto:"), 3, 10, '"goto" ต้องเป็นข้อความ'],
  [
    "negative count",
    steps("  - expect: { css: a, count: { min: -1 } }"),
    3,
    37,
    '"min" ต้องไม่น้อยกว่า 0',
  ],
  [
    "count without limits",
    steps("  - expect: { css: a, count: {} }"),
    3,
    30,
    "ต้องมี min หรือ max",
  ],
  [
    "bad enum",
    steps("  - storage: { type: disk, clear: true }"),
    3,
    22,
    '"type" ต้องเป็น localStorage, sessionStorage, cookie',
  ],
  [
    "bad variable name",
    "name: x\nvariables: { 1a: b }\nsteps:\n  - goto: /\n",
    2,
    18,
    "ชื่อใช้ได้เฉพาะตัวอักษรไทยหรืออังกฤษ ตัวเลข และ _ และห้ามขึ้นต้นด้วยตัวเลข",
  ],
  ["empty file", "", 1, 1, "ต้องเป็นชุดของ field"],
])("points at the line: %s", async (_name, text, line, column, message) => {
  const diagnostics = await failure(() => parseTest("a.probe.yaml", text));
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]).toMatchObject({
    file: "a.probe.yaml",
    line,
    column,
  });
  expect(diagnostics[0]?.message).toContain(message);
});

it("reports every problem at once", async () => {
  const text = steps("  - clik: a\n  - hovr: b");
  expect(await failure(() => parseTest("a", text))).toHaveLength(2);
});

it("explains YAML that does not parse", async () => {
  const [plain] = await failure(() => parseTest("a", "name: x\nsteps: [\n"));
  expect(plain?.message).toMatch(/^YAML ผิดรูปแบบ/);
  expect(plain?.message).not.toContain("เครื่องหมายคำพูด");
  const text = steps("  - use: login\n    with: { email: ${env.QA_EMAIL} }");
  const [hinted] = await failure(() => parseTest("a", text));
  expect(hinted).toMatchObject({ line: 4 });
  expect(hinted?.message).toContain('เช่น "${name}"');
});

it.each(["Enter", "Control+A", "ControlOrMeta+Shift+A", "+"])(
  "accepts the key %s",
  (key) => {
    const { test } = parseTest("a", steps(`  - press: "${key}"`));
    expect(test.steps).toEqual([{ press: key }]);
  },
);
