import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createProject, loadProject } from "@probevia/core";
import { describe, expect, it } from "vitest";
import { engine, folder, seenChange, shop, writeFiles } from "./helpers.js";

async function contents(dir: string) {
  const names = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = names.filter((entry) => entry.isFile());
  const pairs = files.map(async ({ parentPath, name }) => {
    const file = join(parentPath, name);
    return [file.slice(dir.length), await readFile(file, "utf8")] as const;
  });
  return Object.fromEntries(await Promise.all(pairs));
}

const environments = {
  dev: "https://dev.example.com",
  staging: "https://staging.example.com",
};
const url = "https://shop.example.com";

describe("creating a project", () => {
  it("makes the same files as probevia init", async () => {
    const { client } = await engine();
    const location = await folder();
    const other = await folder();
    const created = await client.call("project.create", {
      location,
      name: "ร้านค้า",
      url,
      browser: "firefox",
      environments,
    });
    await createProject({
      dir: other,
      name: "ร้านค้า",
      url,
      browser: "firefox",
      environments,
    });
    expect(created).toMatchObject({
      path: join(location, "ร้านค้า"),
      state: "ready",
      name: "ร้านค้า",
      browser: "firefox",
      url: "https://dev.example.com",
      environments: ["dev", "staging"],
      defaultEnvironment: "dev",
      testCount: 1,
    });
    expect(await contents(created.path)).toEqual(await contents(other));
  });

  it("leaves a project that is already there", async () => {
    const { client } = await engine();
    const location = await folder({ "a/probevia.config.yaml": "mine" });
    const params = { name: "a", url, browser: "chromium" as const };
    await expect(
      client.call("project.create", { location, environments: {}, ...params }),
    ).rejects.toMatchObject({ reason: "projectExists" });
    await expect(
      client.call("project.create", {
        location,
        environments: {},
        ...params,
        name: "b",
        url: "shop",
      }),
    ).rejects.toMatchObject({
      reason: "problems",
      problems: [{ message: { params: ["shop"] } }],
    });
  });
});

describe("the state of a folder", () => {
  it("tells a missing folder, a missing config and a broken one", async () => {
    const { client } = await engine();
    const dir = await folder();
    const stateOf = (path: string) => client.call("project.summary", { path });
    expect((await stateOf(join(dir, "gone"))).state).toBe("missing");
    expect((await stateOf(dir)).state).toBe("noConfig");
    await writeFiles(dir, { "probevia.config.yaml": "version: 1\nnam: x\n" });
    expect(await stateOf(dir)).toMatchObject({
      state: "invalid",
      problems: [{ line: 2, message: { text: expect.any(String) } }],
    });
    await writeFiles(dir, { "probevia.config.yaml": "version: 1\nname: x\n" });
    const summary = await stateOf(dir);
    expect(summary).toMatchObject({ state: "ready", environments: [] });
    expect(summary.url).toBeUndefined();
  });
});

describe("settings", () => {
  it("reads settings and says which secrets have no value", async () => {
    const { client } = await engine();
    const path = await shop({
      ".env.staging": "QA_PASSWORD=very-secret",
      "tests/a.probe.yaml":
        "name: a\nsteps:\n  - type: { into: { label: x }, text: '${env.QA_PASSWORD}' }\n",
    });
    const settings = await client.call("project.settings", { path });
    expect(settings).toMatchObject({
      name: "shop",
      targets: [{ name: "web", baseUrl: url }],
      environments: [
        { name: "dev", targets: { web: url }, variables: {} },
        { name: "staging" },
      ],
      defaultEnvironment: "dev",
      defaultBrowser: "chromium",
      timeout: "10s",
      retries: 0,
    });
    expect(settings.browser).toBeUndefined();
    const password = settings.secrets.find(({ name }) =>
      name.includes("PASSWORD"),
    );
    expect(password?.missingIn).toEqual(["dev"]);
    expect(JSON.stringify(settings)).not.toContain("very-secret");
  });

  it("saves a secret without answering with it", async () => {
    const { client } = await engine();
    const path = await shop({
      "tests/a.probe.yaml":
        "name: a\nsteps:\n  - type: { into: { label: x }, text: '${env.QA_PASSWORD}' }\n",
    });
    const secret = { path, name: "QA_PASSWORD", value: "very-secret" };
    expect(await client.call("secret.save", secret)).toBeNull();
    const settings = await client.call("project.settings", { path });
    expect(settings.secrets).toMatchObject([
      { name: "QA_PASSWORD", ownIn: [], missingIn: [] },
    ]);
    await client.call("secret.save", { ...secret, environment: "dev" });
    const own = await client.call("project.settings", { path });
    expect(own.secrets).toMatchObject([{ ownIn: ["dev"] }]);
    const broken = client.call("secret.save", { ...secret, value: "a\nb" });
    await expect(broken).rejects.toMatchObject({ reason: "invalidRequest" });
  });

  it("keeps a secret variable out of the config, also in a copy", async () => {
    const { client } = await engine();
    const path = await shop();
    const variable = { path, environment: "dev", name: "pin", value: "12" };
    expect(await client.call("variable.saveSecret", variable)).toBeNull();
    const copy = { path, from: "dev", to: "qa" };
    expect(await client.call("environment.copy", copy)).toBeNull();
    const settings = await client.call("project.settings", { path });
    expect(settings.environments).toMatchObject([
      { name: "dev", variables: { pin: "${env.SECRET_PIN}" } },
      { name: "staging", variables: {} },
      { name: "qa", variables: { pin: "${env.SECRET_PIN}" } },
    ]);
    expect(settings.secrets).toMatchObject([{ ownIn: ["dev", "qa"] }]);
  });

  it("writes changes that the CLI then reads", async () => {
    const { client } = await engine();
    const path = await shop();
    const updated = await client.call("project.update", {
      path,
      changes: [
        { path: ["settings", "retries"], value: 2 },
        { path: ["environments", "dev", "variables"], value: { user: "qa" } },
      ],
    });
    expect(updated.retries).toBe(2);
    const { config } = await loadProject({ cwd: path });
    expect(config.settings.retries).toBe(2);
    expect(config.variables).toEqual({ user: "qa" });
  });

  it("keeps every change when several arrive at once", async () => {
    const { client } = await engine();
    const path = await shop();
    const save = (name: string, value: string | number) =>
      client.call("project.update", {
        path,
        changes: [{ path: ["settings", name], value }],
      });
    await Promise.all([
      save("retries", 3),
      expect(save("timeout", "soon")).rejects.toThrow(),
      save("browser", "webkit"),
      save("timeout", "4s"),
    ]);
    const settings = await client.call("project.settings", { path });
    expect(settings).toMatchObject({
      retries: 3,
      browser: "webkit",
      timeout: "4s",
    });
  });

  it("never reads a config that is half written", async () => {
    const { client } = await engine();
    const path = await shop();
    let saving = true;
    const read = async () => {
      while (saving) {
        await client.call("project.settings", { path });
        const { state } = await client.call("project.summary", { path });
        expect(state).toBe("ready");
      }
    };
    const save = async () => {
      for (let count = 0; count < 60; count += 1) {
        await client.call("project.update", {
          path,
          changes: [{ path: ["settings", "retries"], value: count % 5 }],
        });
      }
      saving = false;
    };
    await Promise.all([save(), read(), read(), read()]);
  });

  it("refuses a secret and an address that is not a URL", async () => {
    const { client } = await engine();
    const path = await shop();
    const before = await contents(path);
    const change = (value: string | object, ...names: string[]) =>
      client.call("project.update", {
        path,
        changes: [{ path: ["environments", ...names], value: value as string }],
      });
    await expect(
      change("abc", "dev", "variables", "password"),
    ).rejects.toMatchObject({ reason: "problems" });
    await expect(
      change({ targets: { web: { baseUrl: "shop" } } }, "qa"),
    ).rejects.toMatchObject({ reason: "problems" });
    await expect(
      change("ftp://x", "dev", "targets", "web", "baseUrl"),
    ).rejects.toMatchObject({ reason: "problems" });
    expect(await contents(path)).toEqual(before);
    await change("${env.SHOP_URL}", "dev", "targets", "web", "baseUrl");
  });

  it("changes the main URL wherever the old one was used", async () => {
    const { client } = await engine();
    const path = await shop();
    const next = "https://new.example.com";
    const settings = await client.call("project.changeUrl", {
      path,
      url: next,
    });
    expect(settings.targets).toEqual([{ name: "web", baseUrl: next }]);
    expect(settings.environments.map(({ targets }) => targets.web)).toEqual([
      next,
      "https://staging.example.com",
    ]);
    const bare = await folder({
      "probevia.config.yaml": "version: 1\nname: x\n",
    });
    const added = await client.call("project.changeUrl", {
      path: bare,
      url: next,
    });
    expect(added.targets).toEqual([{ name: "web", baseUrl: next }]);
  });
});

describe("tests", () => {
  it("lists tests with their suite, browsers and problems", async () => {
    const { client } = await engine();
    const path = await shop({
      "tests/cart/a.probe.yaml":
        "name: a\nbrowsers: [firefox, webkit]\nsteps:\n  - goto: /\n",
      "tests/b.probe.yaml": "name: b\n",
    });
    const { tests, problems } = await client.call("tests.list", { path });
    expect(tests).toMatchObject([
      { suite: "cart", browsers: ["firefox", "webkit"] },
      { file: "tests/smoke.probe.yaml", suite: "", browsers: ["chromium"] },
    ]);
    expect(problems).toMatchObject([
      { file: join(path, "tests/b.probe.yaml") },
    ]);
  });

  it("changes the name and tags, and moves a test", async () => {
    const { client } = await engine();
    const path = await shop();
    const file = "tests/smoke.probe.yaml";
    await client.call("tests.rename", { path, file, name: "ใหม่" });
    await client.call("tests.setTags", { path, file, tags: ["แรก"] });
    const moved = await client.call("tests.move", { path, file, suite: "ชุด" });
    expect(moved).toEqual({ file: "tests/ชุด/smoke.probe.yaml" });
    const { tests } = await client.call("tests.list", { path });
    expect(tests).toMatchObject([{ name: "ใหม่", suite: "ชุด", tags: ["แรก"] }]);
  });

  it("duplicates and deletes a test", async () => {
    const { client } = await engine();
    const path = await shop();
    const file = "tests/smoke.probe.yaml";
    const copy = await client.call("tests.duplicate", {
      path,
      file,
      name: "สำเนา",
    });
    expect(copy).toEqual({ file: "tests/สำเนา.probe.yaml" });
    await client.call("tests.delete", { path, file });
    const { tests } = await client.call("tests.list", { path });
    expect(tests).toMatchObject([{ name: "สำเนา", ...copy }]);
  });
});

describe("watching", () => {
  it("tells when a file is changed by another program", async () => {
    const { client, next } = await engine();
    const path = await shop();
    await client.call("project.watch", { path });
    await writeFile(join(path, "notes.txt"), "ignored");
    const change = () =>
      writeFile(join(path, "tests", "new.probe.yaml"), "name: x");
    expect(await seenChange(next, change)).toEqual({
      type: "projectChanged",
      path,
    });
  });

  it("tells when the folder of a run is deleted", async () => {
    const { client, next } = await engine();
    const runs = Array.from(
      { length: 20 },
      (_, index) => `probevia-results/20261223-0000${index + 10}-aaaaaa`,
    );
    const path = await shop(
      Object.fromEntries(runs.map((run) => [`${run}/notes.txt`, ""])),
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await client.call("project.watch", { path });
    const remove = async () => {
      const run = runs.pop();
      if (run) await rm(join(path, run), { recursive: true });
    };
    expect(await seenChange(next, remove)).toMatchObject({ path });
  });

  it("says nothing when the app only reads the results", async () => {
    const { client, events } = await engine();
    const path = await shop({ "probevia-results/notes.txt": "" });
    const read = () =>
      client.call("project.overview", { path, from: new Date().toISOString() });
    await read();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await client.call("project.watch", { path });
    for (let times = 0; times < 3; times += 1) {
      await read();
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    expect(events).toEqual([]);
  });

  it("stops when told, and accepts a folder that is gone", async () => {
    const { client, events } = await engine();
    const path = await shop();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await client.call("project.watch", { path: join(path, "gone") });
    await client.call("project.watch", { path });
    await writeFile(join(path, "notes.txt"), "ignored");
    await mkdir(join(path, "node_modules", "a"), { recursive: true });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await client.call("project.watch", { path: null });
    await rm(join(path, "tests"), { recursive: true });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(events).toEqual([]);
  });
});
