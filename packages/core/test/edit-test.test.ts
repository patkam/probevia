import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  deleteTest,
  displayPath,
  duplicateTest,
  markReviewed,
  moveTest,
  renameTest,
  setTestData,
  setTestTags,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const steps = "steps:\n  - goto: https://example.com\n";

it.each([
  ["name: a\n", ["smoke", " cart ", "smoke"], "name: a\ntags: [smoke, cart]\n"],
  [
    "name: a # first\ntags: [old] # why\n",
    ["ตะกร้า"],
    "name: a # first\ntags: [ตะกร้า] # why\n",
  ],
  ["name: a\ntags:\n  - old\n  - older\n", ["new"], "name: a\ntags: [new]\n"],
  ["name: a\ntags: [old]\n", [], "name: a\n"],
  ["name: a\n", [], "name: a\n"],
  ["name: a\r\n", ["b"], "name: a\r\ntags: [b]\r\n"],
])("rewrites only the tags of %j", async (header, tags, expected) => {
  const end = header.includes("\r") ? steps.replaceAll("\n", "\r\n") : steps;
  const dir = await project({ "tests/a.probe.yaml": header + end });
  await setTestTags(dir, "tests/a.probe.yaml", tags);
  const text = await readFile(join(dir, "tests/a.probe.yaml"), "utf8");
  expect(text).toBe(expected + end);
});

it.each([
  ["name: a # first\n", " ซื้อของ ", "name: ซื้อของ # first\n"],
  ['name: "a"\r\ntags: [b]\r\n', "b: c #1", 'name: "b: c #1"\r\ntags: [b]\r\n'],
  ["name: a\n", "true", 'name: "true"\n'],
  ["name: >-\n  a\n  b\n", "c", "name: c\n"],
])("rewrites only the name of %j", async (header, name, expected) => {
  const end = header.includes("\r") ? steps.replaceAll("\n", "\r\n") : steps;
  const path = "tests/a.probe.yaml";
  const dir = await project({ [path]: header + end });
  await renameTest(dir, path, name);
  expect(await readFile(join(dir, path), "utf8")).toBe(expected + end);
});

it("keeps the file when the new name is empty or the test is code", async () => {
  const path = "tests/a.probe.yaml";
  const text = `name: a\n${steps}`;
  const dir = await project({ [path]: text, "tests/a.probe.ts": "" });
  await failure(() => renameTest(dir, path, "  "));
  expect(await readFile(join(dir, path), "utf8")).toBe(text);
  const [code] = await failure(() => renameTest(dir, "tests/a.probe.ts", "b"));
  expect(code?.message).toContain("TypeScript");
});

it("duplicates a test beside it under a new name and keeps the rest", async () => {
  const path = "tests/cart/a.probe.yaml";
  const text = `# why\nname: a # first\ntags: [b]\n${steps}`;
  const dir = await project({ [path]: text });
  const files = [];
  for (const name of [" ซื้อ/ของ ", "ซื้อ/ของ"]) {
    files.push(displayPath(await duplicateTest(dir, path, name), dir));
  }
  expect(files).toEqual([
    "tests/cart/ซื้อ-ของ.probe.yaml",
    "tests/cart/ซื้อ-ของ-2.probe.yaml",
  ]);
  expect(await readFile(join(dir, files[1] as string), "utf8")).toBe(
    text.replace("name: a", "name: ซื้อ/ของ"),
  );
  expect(await readFile(join(dir, path), "utf8")).toBe(text);
});

it("does not duplicate code or a test without a name", async () => {
  const dir = await project({
    "tests/a.probe.yaml": `name: a\n${steps}`,
    "tests/a.probe.ts": "",
  });
  await failure(() => duplicateTest(dir, "tests/a.probe.yaml", " "));
  const [code] = await failure(() =>
    duplicateTest(dir, "tests/a.probe.ts", "b"),
  );
  expect(code?.message).toContain("TypeScript");
  expect(await readdir(join(dir, "tests"))).toHaveLength(2);
});

it("deletes only test files inside the tests folder", async () => {
  const dir = await project({
    "tests/a.probe.yaml": `name: a\n${steps}`,
    "tests/b.probe.ts": "",
    "tests/notes.txt": "",
    "c.probe.yaml": "",
  });
  await deleteTest(dir, "tests/a.probe.yaml");
  await deleteTest(dir, "tests/b.probe.ts");
  const [other] = await failure(() => deleteTest(dir, "tests/notes.txt"));
  expect(other?.message).toContain("notes.txt");
  await failure(() => deleteTest(dir, "c.probe.yaml"));
  await access(join(dir, "c.probe.yaml"));
  expect(await readdir(join(dir, "tests"))).toEqual(["notes.txt"]);
});

it("adds tags after a name at the end of the file", async () => {
  const dir = await project({
    "tests/a.probe.yaml": `${steps}name: a`,
  });
  await setTestTags(dir, "tests/a.probe.yaml", ["b"]);
  const text = await readFile(join(dir, "tests/a.probe.yaml"), "utf8");
  expect(text).toBe(`${steps}name: a\ntags: [b]\n`);
});

it("changes only YAML tests of the project", async () => {
  const dir = await project({ "tests/a.probe.ts": "" });
  const [typescript] = await failure(() =>
    setTestTags(dir, "tests/a.probe.ts", ["b"]),
  );
  expect(typescript?.message).toContain("TypeScript");
  const [outside] = await failure(() =>
    setTestTags(dir, "../a.probe.yaml", ["b"]),
  );
  expect(outside?.message).toContain("tests/");
});

it("moves a test into a suite and back", async () => {
  const dir = await project({ "tests/a.probe.yaml": `name: a\n${steps}` });
  const moved = await moveTest(dir, "tests/a.probe.yaml", " ตะกร้า / ลบ ");
  expect(displayPath(moved, dir)).toBe("tests/ตะกร้า/ลบ/a.probe.yaml");
  await access(moved);
  expect(await moveTest(dir, "tests/ตะกร้า/ลบ/a.probe.yaml", "ตะกร้า/ลบ")).toBe(
    moved,
  );
  const back = await moveTest(dir, "tests/ตะกร้า/ลบ/a.probe.yaml", "");
  expect(displayPath(back, dir)).toBe("tests/a.probe.yaml");
});

it("does not replace a test, or leave the tests folder", async () => {
  const dir = await project({
    "tests/a.probe.yaml": "mine",
    "tests/cart/a.probe.yaml": "other",
  });
  const [taken] = await failure(() =>
    moveTest(dir, "tests/a.probe.yaml", "cart"),
  );
  expect(taken?.message).toContain('"cart"');
  const moved = await moveTest(dir, "tests/a.probe.yaml", "../..");
  expect(displayPath(moved, dir)).toMatch(/^tests\//);
});

it("takes away only the review label", async () => {
  const path = "tests/a.probe.yaml";
  const header = "name: a\ncreatedBy: mcp # Claude\n";
  const dir = await project({
    [path]: `${header}needsReview: true # yet\n${steps}`,
  });
  await markReviewed(dir, path);
  expect(await readFile(join(dir, path), "utf8")).toBe(header + steps);
  await markReviewed(dir, path);
  expect(await readFile(join(dir, path), "utf8")).toBe(header + steps);
});

it.each([
  ["name: a\n", { file: "data/a.csv" }, "name: a\ndata: data/a.csv\n"],
  [
    "name: a\nvariables:\n  b: 1\n\n# why\n",
    { file: "data/a.xlsx", sheet: "one" },
    "name: a\nvariables:\n  b: 1\ndata:\n  file: data/a.xlsx\n  sheet: one\n\n# why\n",
  ],
  [
    "name: a\ndata:\n  file: data/a.xlsx\n  sheet: one\ntags: [b]\n",
    { file: "data/b.csv" },
    "name: a\ntags: [b]\ndata: data/b.csv\n",
  ],
  ["name: a\ndata: data/a.csv\n", undefined, "name: a\n"],
  ["name: a\r\n", { file: "a.csv" }, "name: a\r\ndata: a.csv\r\n"],
])("rewrites only the data of %j", async (header, data, expected) => {
  const end = header.includes("\r") ? steps.replaceAll("\n", "\r\n") : steps;
  const dir = await project({ "tests/a.probe.yaml": header + end });
  await setTestData(dir, "tests/a.probe.yaml", data);
  const text = await readFile(join(dir, "tests/a.probe.yaml"), "utf8");
  expect(text).toBe(expected + end);
});
