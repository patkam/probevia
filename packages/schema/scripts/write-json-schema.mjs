import { writeFile } from "node:fs/promises";
import {
  configJsonSchema,
  flowFileJsonSchema,
  resultsJsonSchema,
  testFileJsonSchema,
} from "../dist/index.js";

const write = (file, schema) =>
  writeFile(
    new URL(`../dist/${file}`, import.meta.url),
    `${JSON.stringify(schema, null, 2)}\n`,
  );

await write("probe.schema.json", testFileJsonSchema());
await write("flow.schema.json", flowFileJsonSchema());
await write("config.schema.json", configJsonSchema());
await write("results.schema.json", resultsJsonSchema());
