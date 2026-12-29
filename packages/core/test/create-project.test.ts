import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createProject, prepareRun } from "../src/index.js";
import { failure, project } from "./helpers.js";

const options = { name: "shop", url: "https://example.com" };

it("creates a project that is ready to run", async () => {
  const dir = await project();
  const environments = {
    dev: "https://dev.example.com",
    staging: "https://staging.example.com",
  };
  const result = await createProject({ dir, ...options, environments });
  expect(result).toEqual({
    created: [
      ".env.example",
      "data/keywords.csv",
      "flows/login.flow.yaml",
      "probevia.config.yaml",
      "tests/smoke.probe.yaml",
      ".gitignore",
    ],
    kept: [],
  });
  const dev = await prepareRun({ cwd: dir });
  const staging = await prepareRun({ cwd: dir, envName: "staging" });
  expect(dev.tests[0]?.baseUrl).toBe("https://dev.example.com");
  expect(staging.tests[0]?.baseUrl).toBe("https://staging.example.com");
  expect(await readFile(join(dir, ".gitignore"), "utf8")).toContain(".env\n");
});

it("does not overwrite a project unless forced", async () => {
  const dir = await project();
  await createProject({ dir, ...options });
  const config = join(dir, "probevia.config.yaml");
  await writeFile(config, "mine");
  const [found] = await failure(() => createProject({ dir, ...options }));
  expect(found?.message).toContain("--force");
  expect(await readFile(config, "utf8")).toBe("mine");
  const forced = await createProject({ dir, ...options, force: true });
  expect(forced.kept).toEqual([".gitignore"]);
  expect(await readFile(config, "utf8")).toContain("name: shop");
});

it("keeps other files and only adds to .gitignore", async () => {
  const dir = await project({
    ".gitignore": "dist\n.env",
    "tests/smoke.probe.yaml": "mine",
  });
  const { kept } = await createProject({ dir, ...options });
  expect(kept).toEqual(["tests/smoke.probe.yaml"]);
  expect(await readFile(join(dir, ".gitignore"), "utf8")).toBe(
    "dist\n.env\n.env.*\n!.env.example\nprobevia-results/\n",
  );
});

it("rejects URLs that a browser cannot open", async () => {
  const dir = await project();
  const environments = { dev: "ftp://example.com" };
  const found = await failure(() =>
    createProject({ dir, name: "x", url: "example", environments }),
  );
  expect(found).toHaveLength(2);
});

it("starts with dev and staging when no environment is given", async () => {
  const dir = await project();
  await createProject({ dir, ...options, browser: "webkit" });
  expect(await readFile(join(dir, "probevia.config.yaml"), "utf8")).toContain(
    "browser: webkit",
  );
  const staging = await prepareRun({ cwd: dir, envName: "staging" });
  const [test] = (await prepareRun({ cwd: dir })).tests;
  expect(staging.tests[0]?.baseUrl).toBe("https://example.com");
  expect(test).toMatchObject({
    name: "เปิดหน้าแรก",
    baseUrl: "https://example.com",
    browser: "webkit",
  });
});

it("writes the sample files in English when asked", async () => {
  const dir = await project();
  const thai = await project();
  const { created } = await createProject({ dir, ...options, language: "en" });
  const other = await createProject({ dir: thai, ...options, language: "th" });
  expect(created).toEqual(other.created);
  const [test] = (await prepareRun({ cwd: dir })).tests;
  expect(test?.name).toBe("Open the home page");
  for (const file of created) {
    expect(await readFile(join(dir, file), "utf8")).not.toMatch(
      /\p{Script=Thai}/u,
    );
  }
});

it("has a login flow that a test can use at once", async () => {
  const dir = await project({
    "tests/account.probe.yaml":
      'name: a\nsteps:\n  - use: login\n    with: { email: "${env.QA_EMAIL}", password: "${env.QA_PASSWORD}" }\n',
    ".env": "QA_EMAIL=qa@example.com\nQA_PASSWORD=a-long-password\n",
  });
  await createProject({ dir, ...options });
  const { tests } = await prepareRun({ cwd: dir, grep: "a" });
  expect(tests.find(({ name }) => name === "a")?.steps).toHaveLength(5);
});

it.each(["ร้าน: หลัก #1", "true", "{{baseUrl}}", '"quoted"'])(
  "keeps the project name %s as written",
  async (name) => {
    const dir = await project();
    await createProject({ dir, ...options, name });
    const { config } = (await prepareRun({ cwd: dir })).project;
    expect(config.name).toBe(name);
  },
);

it("only has template files without leftover placeholders", async () => {
  const dir = await project();
  const { created } = await createProject({ dir, ...options });
  for (const path of created) {
    expect(await readFile(join(dir, path), "utf8")).not.toContain("{{");
  }
});
