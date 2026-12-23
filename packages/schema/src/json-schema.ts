import { z } from "zod";
import { configSchema } from "./config.js";
import { flowFileSchema } from "./flow-file.js";
import { resultsSchema } from "./results.js";
import { testFileSchema } from "./test-file.js";

function withId(schema: z.ZodType, id: string, title: string) {
  const { $schema, ...body } = z.toJSONSchema(schema, {
    target: "draft-7",
    reused: "ref",
  });
  return { $schema, $id: id, title, ...body };
}

export function testFileJsonSchema() {
  return withId(
    testFileSchema,
    "urn:probevia:schema:probe:v1",
    "Probevia test",
  );
}

export function flowFileJsonSchema() {
  return withId(
    flowFileSchema,
    "urn:probevia:schema:flow:v1",
    "Probevia reusable steps",
  );
}

export function configJsonSchema() {
  return withId(
    configSchema,
    "urn:probevia:schema:config:v1",
    "Probevia config",
  );
}

export function resultsJsonSchema() {
  return withId(
    resultsSchema,
    "urn:probevia:schema:results:v1",
    "Probevia results",
  );
}
