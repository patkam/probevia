import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestFile } from "@probevia/schema";
import { expect, it } from "vitest";
import { loadTests, stringifyTest, writeNewTest } from "../src/index.js";
import { project } from "./helpers.js";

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
