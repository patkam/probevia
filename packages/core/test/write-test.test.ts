import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestFile } from "@probevia/schema";
import { expect, it } from "vitest";
import {
  listRunIds,
  loadTests,
  readResults,
  stringifyTest,
  writeNewTest,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const test: TestFile = {
  steps: [{ goto: "/" }],
  name: "ค้นหา: a/b",
  needsReview: true,
  createdBy: "mcp",
};

it("writes the header before the steps", () => {
  expect(stringifyTest(test)).toBe(
    'name: "ค้นหา: a/b"\ncreatedBy: mcp\nneedsReview: true\nsteps:\n  - goto: /\n',
  );
});

it("numbers a file instead of writing over the old one", async () => {
  const dir = await project({ "tests/ค้นหา- a-b.probe.yaml": "mine" });
  const second = await writeNewTest(dir, test);
  const third = await writeNewTest(dir, test);
  expect([second, third]).toEqual([
    join(dir, "tests/ค้นหา- a-b-2.probe.yaml"),
    join(dir, "tests/ค้นหา- a-b-3.probe.yaml"),
  ]);
  const old = join(dir, "tests/ค้นหา- a-b.probe.yaml");
  expect(await readFile(old, "utf8")).toBe("mine");
  expect((await loadTests(second))[0]?.test).toEqual(test);
});

it("lists runs from new to old and explains results it cannot read", async () => {
  const old = "20261223-080000-aaaaaa";
  const recent = "20261223-090000-bbbbbb";
  const dir = await project({
    [`${old}/results.json`]: "{}",
    [`${recent}/report.html`]: "",
    "mcp-log/2026-12-23.jsonl": "",
  });
  expect(await listRunIds(dir)).toEqual([recent, old]);
  expect(await listRunIds(join(dir, "none"))).toEqual([]);
  const messageOf = async (id: string) =>
    (await failure(() => readResults(dir, id)))[0]?.message;
  expect(await messageOf("../secrets")).toContain("ไม่ใช่ id");
  expect(await messageOf(recent)).toContain("ไม่พบผล");
  expect(await messageOf(old)).toContain("อ่านผล");
});
