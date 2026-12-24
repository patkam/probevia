import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  copyEnvironment,
  loadProject,
  saveSecretVariable,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `version: 1
name: shop
defaultEnv: dev
environments:
  # office network
  dev:
    variables: { user: qa, pin: 12, link: "\${env.HOST}/a", empty: "" }
    settings: { retries: 2 }
  staging: {}
`;

const start = (files: Record<string, string> = {}) =>
  project({ "probevia.config.yaml": config, ...files });

const textOf = (dir: string, file: string) => readFile(join(dir, file), "utf8");

const loaded = (dir: string, envName: string) =>
  loadProject({ cwd: dir, envName, processEnv: { HOST: "h" } });

it("moves a value to the .env of its environment and tests read it as before", async () => {
  const dir = await start();
  await saveSecretVariable(dir, { environment: "dev", name: "pin" }, {});
  expect(await textOf(dir, ".env.dev")).toBe("SECRET_PIN='12'\n");
  expect(await textOf(dir, ".gitignore")).toContain(".env.*");
  const text = await textOf(dir, "probevia.config.yaml");
  expect(text).toContain("# office network");
  expect(text).not.toContain("12");
  const { config: read, secrets } = await loaded(dir, "dev");
  expect(read.variables.pin).toBe("12");
  expect(secrets.mask("pin 12")).toBe("pin ••••");
});

it("adds a secret, then changes only its value", async () => {
  const dir = await start();
  const variable = { environment: "dev", name: "token" };
  await saveSecretVariable(dir, { ...variable, value: "one" }, {});
  const text = await textOf(dir, "probevia.config.yaml");
  await saveSecretVariable(dir, { ...variable, value: "two" }, {});
  expect(await textOf(dir, "probevia.config.yaml")).toBe(text);
  expect(await textOf(dir, ".env.dev")).toBe("TOKEN='two'\n");
  expect((await loaded(dir, "dev")).config.variables.token).toBe("two");
});

it("uses the same name in every environment, and no name that is taken", async () => {
  const dir = await start({
    ".env": "TOKEN=x\n",
    "tests/a.probe.yaml": "text: ${env.TOKEN_2}\n",
  });
  const save = (environment: string, name: string, value: string) =>
    saveSecretVariable(dir, { environment, name, value }, { TOKEN_3: "x" });
  await save("dev", "token", "one");
  await save("staging", "token", "two");
  await save("staging", "รหัส", "three");
  expect(await textOf(dir, ".env.dev")).toBe("TOKEN_4='one'\n");
  expect(await textOf(dir, ".env.staging")).toBe(
    "TOKEN_4='two'\nSECRET='three'\n",
  );
});

it("marks an empty variable as a secret that still needs a value", async () => {
  const dir = await start();
  await saveSecretVariable(dir, { environment: "dev", name: "empty" }, {});
  expect(await textOf(dir, "probevia.config.yaml")).toContain(
    "${env.SECRET_EMPTY}",
  );
  await expect(textOf(dir, ".env.dev")).rejects.toThrow("ENOENT");
});

it("refuses a value made of other values, and an unknown environment", async () => {
  const dir = await start();
  const [mixed] = await failure(() =>
    saveSecretVariable(dir, { environment: "dev", name: "link" }, {}),
  );
  expect(mixed?.message).toContain("พิมพ์ค่าจริงแทนก่อน");
  const [unknown] = await failure(() =>
    saveSecretVariable(dir, { environment: "toString", name: "a" }, {}),
  );
  expect(unknown?.message).toContain("ไม่มี environment");
  expect(await textOf(dir, "probevia.config.yaml")).toBe(config);
});

it("copies an environment with its settings and secrets", async () => {
  const dir = await start();
  await saveSecretVariable(dir, { environment: "dev", name: "pin" }, {});
  await copyEnvironment(dir, "dev", "uat");
  await saveSecretVariable(
    dir,
    { environment: "uat", name: "pin", value: "99" },
    {},
  );
  const { config: copy } = await loaded(dir, "uat");
  expect(copy.variables).toMatchObject({ user: "qa", pin: "99" });
  expect(copy.settings.retries).toBe(2);
  expect((await loaded(dir, "dev")).config.variables.pin).toBe("12");
});

it("chooses a default when a copy is the second environment", async () => {
  const dir = await project({
    "probevia.config.yaml":
      "version: 1\nname: x\nenvironments:\n  live: { variables: { a: b } }\n",
  });
  await copyEnvironment(dir, "live", "test");
  expect((await loadProject({ cwd: dir })).config.envName).toBe("live");
});

it("leaves everything as it was when it cannot copy", async () => {
  const dir = await start({ ".env.dev": "A=1\n", ".env.old": "A=2\n" });
  const messageOf = async (to: string) =>
    (await failure(() => copyEnvironment(dir, "dev", to)))[0]?.message;
  expect(await messageOf("staging")).toContain("อยู่แล้ว");
  expect(await messageOf("old")).toContain(".env.old");
  expect(await messageOf("example")).toContain("เก็บค่าลับแยกไม่ได้");
  expect(await textOf(dir, ".env.old")).toBe("A=2\n");
  expect(await textOf(dir, "probevia.config.yaml")).toBe(config);
});

it("removes the copied secrets when the config cannot be written", async () => {
  const dir = await project({
    "probevia.config.yaml":
      "version: 1\nname: x\nenvironments:\n  dev: { variables: { password: abc } }\n",
    ".env.dev": "A=1\n",
  });
  const [problem] = await failure(() => copyEnvironment(dir, "dev", "qa"));
  expect(problem?.message).toContain("ดูเป็นค่าลับ");
  await expect(textOf(dir, ".env.qa")).rejects.toThrow("ENOENT");
});

it("passes on an unexpected failure to write the secrets", async () => {
  const dir = await start({ ".env.dev/file": "x" });
  await expect(copyEnvironment(dir, "dev", "qa")).rejects.toThrow("EISDIR");
});
