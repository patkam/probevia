import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Step } from "@probevia/schema";
import { expect, it } from "vitest";
import {
  type EditedStep,
  editSteps,
  parseTest,
  saveSteps,
  stringifyStep,
  versionOf,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const cart = `name: ตะกร้า # ชื่อ
steps:
  # เปิดร้าน
  - goto: "/"   # หน้าแรก

  # หาของ
  - type:
      into:
        placeholder: ค้นหา
        fallback: [{ testId: search }]
      text: 'หูฟัง'
  - click: { role: button,  name: "ค้นหา" } # กดเลย
  - shell:
      run: |
        # ไม่ใช่ comment
        node a.mjs
  # ท้ายสุด
  - expect:
      { css: ".card", text: { contains: "หูฟัง" } }
# จบ
`;

const stepsIn = (text: string) =>
  parseTest("a.probe.yaml", text).test.steps.map(
    (step, from): EditedStep => ({ step, from }),
  );

const edit = (text: string, steps: EditedStep[]) =>
  editSteps("a.probe.yaml", text, { beforeEach: [], steps, afterEach: [] });

const linesChanged = (before: string, after: string) => {
  const former = before.split("\n");
  const next = after.split("\n");
  return {
    removed: former.filter((line) => !next.includes(line)),
    added: next.filter((line) => !former.includes(line)),
  };
};

const change = (index: number, step: Step) =>
  edit(
    cart,
    stepsIn(cart).map((item) =>
      item.from === index ? { ...item, step } : item,
    ),
  );

it("keeps the file as it is when nothing changed", () => {
  expect(edit(cart, stepsIn(cart))).toBe(cart);
});

it("moves a step together with its comments", () => {
  const [goto, type, click, shell, check] = stepsIn(cart) as [
    EditedStep,
    EditedStep,
    EditedStep,
    EditedStep,
    EditedStep,
  ];
  const text = edit(cart, [type, goto, check, click, shell]);
  expect(text.split("\n").toSorted()).toEqual(cart.split("\n").toSorted());
  expect(text).toContain('  # เปิดร้าน\n  - goto: "/"   # หน้าแรก\n  # ท้ายสุด');
  expect(text).toContain("node a.mjs\n# จบ\n");
});

it.each<[string, number, Step, { removed: string[]; added: string[] }]>([
  [
    "a value",
    0,
    { goto: "/cart" },
    {
      removed: ['  - goto: "/"   # หน้าแรก'],
      added: ["  - goto: /cart   # หน้าแรก"],
    },
  ],
  [
    "a nested value",
    1,
    {
      type: {
        into: { placeholder: "ค้นหา", fallback: [{ testId: "search" }] },
        text: "${keyword}",
      },
    },
    {
      removed: ["      text: 'หูฟัง'"],
      added: ['      text: "${keyword}"'],
    },
  ],
  [
    "a new field",
    2,
    { click: { role: "button", name: "ค้นหา" }, enabled: false },
    { removed: [], added: ["    enabled: false"] },
  ],
])("changes only %s", (_what, index, step, expected) => {
  const { removed, added } = linesChanged(cart, change(index, step));
  expect({ removed, added }).toEqual(expected);
});

it("removes a field and leaves the other steps alone", () => {
  const off = change(0, { goto: "/", timeout: "5s" });
  expect(off).toContain("    timeout: 5s\n");
  const [first, ...rest] = stepsIn(off) as [EditedStep, ...EditedStep[]];
  const back = edit(off, [{ ...first, step: { goto: "/" } }, ...rest]);
  expect(back).toBe(cart);
});

it("replaces a step with another kind of step", () => {
  expect(change(0, { wait: "2s" })).toContain("  # เปิดร้าน\n  - wait: 2s\n");
  const shorter = change(3, { wait: "2s" });
  expect(shorter).not.toContain("node a.mjs");
  expect(shorter).toContain("  - wait: 2s\n  # ท้ายสุด\n");
  const hidden: Step = {
    expect: { role: "button", name: "ค้นหา", hidden: true },
    timeout: "2s",
  };
  expect(change(2, hidden)).toContain(
    "  - expect: { role: button, name: ค้นหา, hidden: true }\n    timeout: 2s\n",
  );
});

it("adds and removes steps", () => {
  const [first, second] = stepsIn(cart) as [EditedStep, EditedStep];
  const text = edit(cart, [
    first,
    { step: { screenshot: { name: "หลังค้นหา", area: "page" } } },
    second,
  ]);
  expect(text).toContain(
    "  - screenshot: { name: หลังค้นหา, area: page }\n\n  # หาของ\n",
  );
  expect(text).not.toContain("click");
  expect(text).toMatch(/'หูฟัง'\n# จบ\n$/);
});

it("finds the text of a step again when only its content is known", () => {
  const steps = stepsIn(cart).map(({ step }) => ({ step }));
  expect(edit(cart, steps)).toBe(cart);
});

it.each([
  "name: a\nsteps:\n- goto: /\n- goto: /b",
  "name: a\r\nsteps:\r\n  - goto: /\r\n  - goto: /b\r\n",
])("keeps line endings and indentation of %j", (text) => {
  const steps = stepsIn(text);
  const moved = edit(text, steps.toReversed());
  const swapped = text
    .replace("/b", "/c")
    .replace("goto: /", "goto: /b")
    .replace("/c", "/");
  expect(moved).toBe(swapped);
  expect(stepsIn(moved).map(({ step }) => step)).toEqual([
    { goto: "/b" },
    { goto: "/" },
  ]);
});

it("edits steps written on one line", () => {
  const text = "name: a\nsteps: [{ goto: / }]\n";
  const edited = edit(text, [...stepsIn(text), { step: { wait: "1s" } }]);
  expect(stepsIn(edited).map(({ step }) => step)).toEqual([
    { goto: "/" },
    { wait: "1s" },
  ]);
});

it("edits a step that repeats another part of the file", () => {
  const text =
    "name: a\nsteps:\n  - click: &button { text: ส่ง }\n  - hover: *button\n";
  const [click] = stepsIn(text) as [EditedStep];
  const edited = edit(text, [
    click,
    { step: { hover: { text: "ลบ" } }, from: 1 },
  ]);
  expect(edited).toBe(text.replace("*button", "{ text: ลบ }"));
});

it("edits the steps around a test and can remove them", () => {
  const text =
    "name: a\nbeforeEach:\n  - goto: /\nsteps:\n  - wait: 1s\nafterEach:\n  - wait: 2s\n";
  const edited = editSteps("a.probe.yaml", text, {
    beforeEach: [{ step: { goto: "/login" }, from: 0 }],
    steps: stepsIn(text),
    afterEach: [],
  });
  expect(edited).toBe(
    "name: a\nbeforeEach:\n  - goto: /login\nsteps:\n  - wait: 1s\n",
  );
});

it("refuses a step that the format does not know", async () => {
  const [problem] = await failure(async () =>
    edit(cart, [{ step: { wait: "soon" } }]),
  );
  expect(problem?.message).toContain("500ms");
});

it("saves only the version that was opened", async () => {
  const dir = await project({ "tests/a.probe.yaml": cart });
  const path = "tests/a.probe.yaml";
  const edited = {
    beforeEach: [],
    steps: stepsIn(cart).slice(0, 1),
    afterEach: [],
  };
  const { version } = await saveSteps(dir, path, versionOf(cart), edited);
  const text = await readFile(join(dir, path), "utf8");
  expect(versionOf(text)).toBe(version);
  await expect(saveSteps(dir, path, versionOf(cart), edited)).rejects.toThrow(
    "a.probe.yaml",
  );
});

it("puts back an earlier text when its steps are wanted again", async () => {
  const path = "tests/a.probe.yaml";
  const dir = await project({ [path]: cart });
  const now = () => readFile(join(dir, path), "utf8");
  const all = { beforeEach: [], steps: stepsIn(cart), afterEach: [] };
  const without = { ...all, steps: all.steps.slice(1) };
  const added = {
    ...all,
    steps: all.steps.map(({ from = 0, step }) =>
      from === 0 ? { step } : { step, from: from - 1 },
    ),
  };
  const first = await saveSteps(dir, path, versionOf(cart), without);
  expect(await now()).toBe(first.text);
  const back = await saveSteps(dir, path, first.version, added, cart);
  expect(back).toEqual({ version: versionOf(cart), text: cart });
  expect(await now()).toBe(cart);

  const again = await saveSteps(dir, path, back.version, without, cart);
  expect(again.text).toBe(first.text);
  const renamed = again.text.replace(/^name:.*$/m, "name: other");
  await writeFile(join(dir, path), renamed);
  await saveSteps(dir, path, versionOf(renamed), added, cart);
  expect(await now()).toContain("name: other");
});

it("does not write TypeScript tests", async () => {
  const dir = await project({ "tests/a.probe.ts": "" });
  const none = { beforeEach: [], steps: [], afterEach: [] };
  const [problem] = await failure(async () => {
    await saveSteps(dir, "tests/a.probe.ts", "", none);
  });
  expect(problem?.message).toContain("TypeScript");
});

it.each<[Step, string]>([
  [{ goto: "/" }, "- goto: /\n"],
  [
    { click: { role: "button", name: "${name}" }, timeout: "5s" },
    '- click: { role: button, name: "${name}" }\n  timeout: 5s\n',
  ],
  [
    {
      type: {
        into: { label: "ที่อยู่สำหรับจัดส่งสินค้า" },
        text: "99/9 ถนนพระรามที่ 9 แขวงห้วยขวาง เขตห้วยขวาง กรุงเทพ",
      },
    },
    "- type:\n    into: { label: ที่อยู่สำหรับจัดส่งสินค้า }\n    text: 99/9 ถนนพระรามที่ 9 แขวงห้วยขวาง เขตห้วยขวาง กรุงเทพ\n",
  ],
  [
    { shell: { run: "one\ntwo\n" } },
    "- shell:\n    run: |\n      one\n      two\n",
  ],
])("writes %j the way people do", (step, text) => {
  expect(stringifyStep(step)).toBe(text);
});
