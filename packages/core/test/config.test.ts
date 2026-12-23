import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultSettings, loadProject, parseConfig } from "../src/index.js";
import { failure, project } from "./helpers.js";

const shop = `version: 1
name: shop
targets:
  web: { baseUrl: https://example.com }
  admin: { baseUrl: https://admin.example.com }
defaultEnv: dev
environments:
  dev:
    targets:
      web: { baseUrl: "https://\${env.HOST}" }
    variables: { size: 5, user: "\${env.QA_USER}" }
  staging:
    settings: { browser: webkit, capture: { video: always } }
settings: { browser: firefox, timeout: 20s }
`;
const env = "HOST=dev.example.com\nQA_USER=somchai\n";

describe("finding the config", () => {
  it("looks in parent folders", async () => {
    const dir = await project({
      "probevia.config.yaml": "version: 1\nname: shop\n",
      "a/b/x.txt": "",
    });
    const { config } = await loadProject({ cwd: join(dir, "a/b") });
    expect(config).toMatchObject({ root: dir, name: "shop" });
    expect(config.settings.resultsDir).toBe(join(dir, "probevia-results"));
  });

  it("runs on defaults with one warning when there is none", async () => {
    const dir = await project();
    const { config, warnings } = await loadProject({ cwd: dir });
    expect(config.settings.browser).toBe(defaultSettings.browser);
    expect(warnings).toHaveLength(1);
  });

  it("rejects a missing --config and --env without a config", async () => {
    const cwd = await project();
    const [missing] = await failure(() =>
      loadProject({ cwd, configPath: "nope.yaml" }),
    );
    expect(missing?.message).toContain("ไม่พบไฟล์ config");
    const [noConfig] = await failure(() =>
      loadProject({ cwd, envName: "dev" }),
    );
    expect(noConfig?.message).toContain('เลือก environment "dev" ไม่ได้');
  });
});

describe("priority of settings", () => {
  it("is flag, environment, config, default", async () => {
    const cwd = await project({ "probevia.config.yaml": shop, ".env": env });
    const settingsOf = async (options: object) =>
      (await loadProject({ cwd, ...options })).config.settings;
    expect(await settingsOf({})).toMatchObject({
      browser: "firefox",
      timeout: "20s",
      retries: 0,
    });
    const staging = await settingsOf({ envName: "staging" });
    expect(staging).toMatchObject({ browser: "webkit", timeout: "20s" });
    expect(staging.capture).toEqual({
      ...defaultSettings.capture,
      video: "always",
    });
    expect(
      await settingsOf({
        envName: "staging",
        overrides: { browser: "chromium", timeout: undefined },
      }),
    ).toMatchObject({ browser: "chromium", timeout: "20s" });
  });
});

describe("environments", () => {
  it("override only the targets they name", async () => {
    const cwd = await project({ "probevia.config.yaml": shop, ".env": env });
    const { config } = await loadProject({ cwd });
    expect(config.targets).toEqual({
      web: { baseUrl: "https://dev.example.com" },
      admin: { baseUrl: "https://admin.example.com" },
    });
    expect(config.variables).toEqual({ size: "5", user: "somchai" });
    const staging = await loadProject({ cwd, envName: "staging" });
    expect(staging.config.targets.web?.baseUrl).toBe("https://example.com");
  });

  it("read the machine first, then .env.<env>, then .env", async () => {
    const cwd = await project({
      "probevia.config.yaml": shop,
      ".env": `${env}A=shared\nB=shared\nC=shared\n`,
      ".env.dev": "B=specific\nC=specific\n",
    });
    const loaded = await loadProject({ cwd, processEnv: { C: "machine" } });
    expect(loaded.env).toMatchObject({
      A: "shared",
      B: "specific",
      C: "machine",
    });
    expect(loaded.secrets.mask("specific machine shared")).toBe(
      "•••• •••• ••••",
    );
  });

  it("report values that are missing with their line", async () => {
    const cwd = await project({ "probevia.config.yaml": shop });
    const found = await failure(() => loadProject({ cwd }));
    expect(found.map(({ line }) => line)).toEqual([10, 11]);
    expect(found[0]?.message).toContain("ไม่พบค่าของ env.HOST");
  });

  it("list what exists when the name is wrong", async () => {
    const cwd = await project({ "probevia.config.yaml": shop, ".env": env });
    const [wrong] = await failure(() =>
      loadProject({ cwd, envName: "stagin" }),
    );
    expect(wrong?.message).toBe(
      'ไม่มี environment "stagin" หมายถึง "staging" ใช่ไหม ที่มีคือ dev, staging',
    );
  });

  it("need a choice when there are several and no default", async () => {
    const config = "version: 1\nname: x\nenvironments: { a: {}, b: {} }\n";
    const cwd = await project({ "probevia.config.yaml": config });
    const [found] = await failure(() => loadProject({ cwd }));
    expect(found).toMatchObject({ line: 3 });
    expect(found?.message).toContain("--env");
  });

  it("pick the only one, and reject a default that does not exist", async () => {
    const one = "version: 1\nname: x\nenvironments: { a: {} }\n";
    const single = await project({ "probevia.config.yaml": one });
    const { config } = await loadProject({ cwd: single });
    expect(config.envName).toBe("a");
    const broken = await project({
      "probevia.config.yaml": "version: 1\nname: x\ndefaultEnv: dev\n",
    });
    const [found] = await failure(() => loadProject({ cwd: broken }));
    expect(found).toMatchObject({ line: 3, column: 13 });
  });
});

describe("mistakes in the config", () => {
  it("point at the line, like a test file", async () => {
    const text = "version: 1\nname: x\nsettings:\n  browsr: firefox\n";
    const [found] = await failure(() => parseConfig("c.yaml", text));
    expect(found).toMatchObject({
      line: 4,
      column: 3,
      message: 'field "browsr" ไม่รู้จัก หมายถึง "browser" ใช่ไหม',
    });
  });

  it("limit numbers", async () => {
    const text =
      "version: 1\nname: x\nsettings: { capture: { frameRate: 90 } }\n";
    const [found] = await failure(() => parseConfig("c.yaml", text));
    expect(found?.message).toBe('"frameRate" ต้องไม่เกิน 60');
  });

  it("catch an environment that overrides an unknown target", async () => {
    const text = `version: 1
name: x
targets: { web: { baseUrl: "https://a.example" } }
environments:
  dev: { targets: { wev: { baseUrl: "https://b.example" } } }
`;
    const [found] = await failure(() => parseConfig("c.yaml", text));
    expect(found).toMatchObject({ line: 5, column: 21 });
    expect(found?.message).toContain('หมายถึง "web" ใช่ไหม');
  });

  it("warn about secrets written in the file", async () => {
    const config = `version: 1
name: x
environments:
  dev:
    variables:
      password: hunter2
      api_token: "\${env.T}"
mcp: { allowlist: [example.com] }
`;
    const cwd = await project({
      "probevia.config.yaml": config,
      ".env": "T=abcdef",
    });
    const { warnings, config: resolved } = await loadProject({ cwd });
    expect(resolved.allowlist).toEqual(["example.com"]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ line: 6, column: 7 });
    expect(warnings[0]?.message).not.toContain("hunter2");
  });
});
