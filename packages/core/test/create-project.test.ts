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
      "probevia.config.yaml",
      "tests/example.probe.yaml",
      ".env.example",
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
    "tests/example.probe.yaml": "mine",
  });
  const { kept } = await createProject({ dir, ...options });
  expect(kept).toEqual(["tests/example.probe.yaml"]);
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
