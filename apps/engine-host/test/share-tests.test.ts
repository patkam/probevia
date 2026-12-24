import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { engine, folder, shop } from "./helpers.js";

it("exports a test and imports it into another project", async () => {
  const text =
    "name: a\nsteps:\n  - type: { into: { css: a }, text: '${env.CODE}${env.PIN}' }\n";
  const from = await shop({ "tests/a.probe.yaml": text });
  const { client } = await engine({ processEnv: { CODE: "1" } });
  const file = join(await folder(), "a.yaml");
  const files = ["tests/a.probe.yaml"];
  const plan = await client.call("tests.exportPlan", { path: from, files });
  expect(plan.name).toBe("a.probe.yaml");
  await client.call("tests.export", { path: from, files, to: file });

  const path = await shop();
  const arriving = await client.call("tests.importPlan", {
    path,
    from: [file],
  });
  expect(arriving).toMatchObject({
    items: [{ path: "tests/a.probe.yaml", state: "new" }],
    problems: [],
    needs: { secrets: ["PIN"] },
  });
  const { version } = arriving;
  expect(
    await client.call("tests.import", {
      path,
      from: [file],
      version,
      choices: {},
    }),
  ).toEqual({ files });
  expect(await readFile(join(path, "tests/a.probe.yaml"), "utf8")).toBe(text);
  await expect(
    client.call("tests.import", { path, from: [file], version, choices: {} }),
  ).rejects.toMatchObject({ reason: "fileChanged" });
});
