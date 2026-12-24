import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildReference } from "../src/reference/build.ts";
import { textsIn } from "../src/reference/describe.ts";
import english from "../src/reference/english.json" with { type: "json" };

const reference = await buildReference();
const missing = textsIn(reference).filter((text) => !(text in english));
if (missing.length > 0) {
  console.error("ยังไม่มีคำแปลใน src/reference/english.json:");
  for (const text of missing) console.error(`  ${JSON.stringify(text)}`);
  process.exit(1);
}
await writeFile(
  join(import.meta.dirname, "../src/reference/reference.json"),
  `${JSON.stringify(reference, null, 2)}\n`,
);
