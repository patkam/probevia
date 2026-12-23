import { readFileSync } from "node:fs";
import { test } from "@probevia/test";

const csv = readFileSync(new URL("../data/keywords.csv", import.meta.url));
const [, ...rows] = csv
  .toString()
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split(","));

for (const [path = "/", keyword = "", count, first = ""] of rows) {
  test(`ค้นหา ${keyword} จาก CSV`, { tags: ["search", "csv"] }, async (p) => {
    await p.goto(path);
    await p.type({ into: { testId: "search-input" }, text: keyword });
    await p.press("Enter");
    await p.expect({ testId: "product-card", count: Number(count) });
    await p.expect({ css: ".card:first-child .name", text: first });
  });
}
