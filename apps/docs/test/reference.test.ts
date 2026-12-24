import { expect, it } from "vitest";
import { buildReference } from "../src/reference/build";
import { textsIn } from "../src/reference/describe";
import english from "../src/reference/english.json";
import { readReference } from "../src/reference/read";

it("is up to date with the schemas, the CLI and the MCP server", async () => {
  const reference = await buildReference();
  expect(readReference()).toEqual(reference);
  expect(new Set(textsIn(reference))).toEqual(new Set(Object.keys(english)));
  expect(reference.commands.map(({ name }) => name)).toContain("probevia run");
  expect(reference.tools.map(({ name }) => name)).toContain("save_test");
  expect(reference.config.map(({ name }) => name)).toContain(
    "settings.capture.video",
  );
});
