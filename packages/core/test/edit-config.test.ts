import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parse } from "yaml";
import { loadProject, updateConfig } from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `# owned by the QA team
version: 1
name: shop # shown in the app
targets:
  web: { baseUrl: "https://example.com" }
defaultEnv: dev

environments:
  dev:
    # only on the office network
    targets:
      web:
        baseUrl: https://dev.example.com
    variables:
      user: qa
  staging:
    targets:
      web:
        baseUrl: https://staging.example.com
mcp:
  allowlist: [example.com]
`;

async function edited(...changes: Parameters<typeof updateConfig>[1]) {
  const dir = await project({ "probevia.config.yaml": config });
  const file = join(dir, "probevia.config.yaml");
  await updateConfig(file, changes);
  return { dir, text: await readFile(file, "utf8") };
}

it("changes one value and leaves the rest of the file as it was", async () => {
  const { dir, text } = await edited(
    { path: ["name"], value: "ร้านค้า: QA" },
    {
      path: ["environments", "dev", "targets", "web", "baseUrl"],
      value: "https://new.example.com",
    },
  );
  expect(text).toBe(
    config
      .replace("name: shop", 'name: "ร้านค้า: QA"')
      .replace("https://dev.example.com", "https://new.example.com"),
  );
  const { config: loaded } = await loadProject({ cwd: dir });
  expect(loaded.targets.web?.baseUrl).toBe("https://new.example.com");
});

it("adds settings and environments and keeps the comments", async () => {
  const { dir, text } = await edited(
    { path: ["settings", "timeout"], value: "5s" },
    { path: ["settings", "retries"], value: 2 },
    {
      path: ["environments", "prod"],
      value: { targets: { web: { baseUrl: "https://example.com" } } },
    },
  );
  expect(text).toContain("# owned by the QA team");
  expect(text).toContain("# shown in the app");
  expect(text).toContain("# only on the office network");
  const { config: loaded } = await loadProject({ cwd: dir, envName: "prod" });
  expect(loaded.settings).toMatchObject({ timeout: "5s", retries: 2 });
});

it("removes a value and the empty group it was in", async () => {
  const { text } = await edited({
    path: ["environments", "dev", "variables", "user"],
  });
  expect(text).not.toContain("variables");
  expect(text).toContain("baseUrl: https://dev.example.com");
});

it("keeps an environment when its last value is removed", async () => {
  const url = ["environments", "staging", "targets", "web"] as const;
  const { text } = await edited({ path: url }, { path: url });
  expect(text).toContain("  staging: {}\n");
  const { text: added } = await edited(
    { path: url },
    { path: [...url, "baseUrl"], value: "https://new.example.com" },
  );
  expect(parse(added).environments.staging).toEqual({
    targets: { web: { baseUrl: "https://new.example.com" } },
  });
});

it("removes an environment when asked to", async () => {
  const { text } = await edited({ path: ["environments", "staging"] });
  expect(Object.keys(parse(text).environments)).toEqual(["dev"]);
});

it("keeps Windows line endings", async () => {
  const dir = await project({
    "probevia.config.yaml": config.replaceAll("\n", "\r\n"),
  });
  const file = join(dir, "probevia.config.yaml");
  await updateConfig(file, [{ path: ["settings", "retries"], value: 1 }]);
  const text = await readFile(file, "utf8");
  expect(text.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  expect(text).toContain("retries: 1\r\n");
});

it("quotes a value that would end a flow map early", async () => {
  const { text } = await edited({
    path: ["targets", "web", "baseUrl"],
    value: "https://example.com/{a},b",
  });
  expect(text).toContain('web: { baseUrl: "https://example.com/{a},b" }');
});

it("does not write a secret, or a config that cannot be read", async () => {
  const dir = await project({ "probevia.config.yaml": config });
  const file = join(dir, "probevia.config.yaml");
  const variables = ["environments", "dev", "variables"];
  const [secret] = await failure(() =>
    updateConfig(file, [
      { path: ["environments", ...variables.slice(1), "password"], value: "x" },
    ]),
  );
  expect(secret?.message).toContain('"password" ดูเป็นค่าลับ');
  const [nested] = await failure(() =>
    updateConfig(file, [
      {
        path: ["environments", "qa"],
        value: { variables: { api_key: "abc", user: "qa" } },
      },
    ]),
  );
  expect(nested?.message).toContain("api_key");
  await failure(() =>
    updateConfig(file, [{ path: ["settings", "timeout"], value: "soon" }]),
  );
  expect(await readFile(file, "utf8")).toBe(config);
  await updateConfig(file, [
    {
      path: ["environments", "dev", "variables", "password"],
      value: "${env.QA_PASSWORD}",
    },
  ]);
  expect(await readFile(file, "utf8")).toContain("${env.QA_PASSWORD}");
});

it("changes nothing when the value to delete is already gone", async () => {
  const text =
    "version: 1\nname: shop\nenvironments:\n  dev: { variables: { a: b } } # ทดลอง\n";
  const cwd = await project({ "probevia.config.yaml": text });
  const file = join(cwd, "probevia.config.yaml");
  await updateConfig(file, [
    { path: ["environments", "dev", "targets", "web"] },
    { path: ["environments", "other", "targets", "web"] },
  ]);
  expect(await readFile(file, "utf8")).toBe(text);
});
