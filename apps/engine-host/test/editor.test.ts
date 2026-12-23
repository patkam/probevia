import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { OpenedTest } from "@probevia/protocol";
import { describe, expect, it } from "vitest";
import { engine, shop } from "./helpers.js";

const file = "tests/find.probe.yaml";
const text = `name: ค้นหา
needsReview: true
variables:
  keyword: รองเท้า
beforeEach:
  - goto: /
steps:
  # พิมพ์คำค้น
  - click: { role: button, name: "ค้นหา" }
  - wait: 1s
`;

async function opened(files: Record<string, string> = { [file]: text }) {
  const path = await shop(files);
  const { client } = await engine();
  const open = async () => {
    const test = await client.call("test.open", { path, file });
    return test as Extract<OpenedTest, { written: "yaml" }>;
  };
  return { path, client, open };
}

describe("editing a test", () => {
  it("opens a YAML test with its steps and version", async () => {
    const { open } = await opened();
    expect(await open()).toEqual({
      written: "yaml",
      text,
      file,
      name: "ค้นหา",
      version: expect.stringMatching(/^[0-9a-f]{64}$/),
      needsReview: true,
      variables: ["keyword"],
      steps: [
        { phase: "beforeEach", step: { goto: "/" }, line: expect.any(Number) },
        {
          phase: "steps",
          step: { click: { role: "button", name: "ค้นหา" } },
          line: expect.any(Number),
        },
        { phase: "steps", step: { wait: "1s" }, line: expect.any(Number) },
      ],
    });
  });

  it("opens a TypeScript test as text", async () => {
    const source = 'import { test } from "@probevia/test";\n';
    const code = "tests/code.probe.ts";
    const { path, client } = await opened({ [code]: source });
    expect(await client.call("test.open", { path, file: code })).toEqual({
      written: "typescript",
      file: code,
      source,
    });
  });

  it("saves only what changed and gives the new version", async () => {
    const { path, client, open } = await opened();
    const { version } = await open();
    const saved = await client.call("test.save", {
      path,
      file,
      version,
      steps: {
        beforeEach: [{ from: 0, step: { goto: "/" } }],
        steps: [
          { from: 0, step: { click: { role: "button", name: "ค้นหา" } } },
          { from: 1, step: { wait: "2s" } },
        ],
        afterEach: [],
      },
    });
    expect(await readFile(join(path, file), "utf8")).toBe(
      text.replace("1s", "2s"),
    );
    expect((await open()).version).toBe(saved.version);
  });

  it("does not write over a file that changed outside the app", async () => {
    const { path, client, open } = await opened();
    const { version } = await open();
    const changed = text.replace("1s", "9s");
    await writeFile(join(path, file), changed);
    await expect(
      client.call("test.save", {
        path,
        file,
        version,
        steps: {
          beforeEach: [],
          steps: [{ step: { goto: "/x" } }],
          afterEach: [],
        },
      }),
    ).rejects.toMatchObject({ reason: "fileChanged" });
    expect(await readFile(join(path, file), "utf8")).toBe(changed);
  });

  it("marks a test as reviewed", async () => {
    const { path, client, open } = await opened();
    await client.call("test.markReviewed", { path, file });
    expect((await open()).needsReview).toBe(false);
    expect(await readFile(join(path, file), "utf8")).toBe(
      text.replace("needsReview: true\n", ""),
    );
  });

  it("writes one step as YAML", async () => {
    const { client } = await opened();
    expect(await client.call("step.yaml", { step: { goto: "/cart" } })).toEqual(
      { text: "- goto: /cart\n" },
    );
  });

  it("lists reusable steps", async () => {
    const { path, client } = await opened({
      "flows/login.flow.yaml":
        "name: เข้าสู่ระบบ\nparams: { user: a }\nsteps:\n  - goto: /login\n",
      "flows/broken.flow.yaml": "steps: 1\n",
      "flows/shop/buy.flow.yaml": "name: buy\nsteps:\n  - use: login\n",
      "tests/a.probe.yaml": "name: a\nsteps:\n  - use: shop/buy\n",
    });
    const flows = await client.call("flows.list", { path });
    expect(flows).toHaveLength(3);
    expect(flows).toContainEqual({
      flow: "login",
      file: "flows/login.flow.yaml",
      name: "เข้าสู่ระบบ",
      readable: true,
      params: { user: "a" },
      keepSession: false,
      steps: [{ goto: "/login" }],
      tests: ["tests/a.probe.yaml"],
      callers: ["flows/shop/buy.flow.yaml"],
    });
    expect(flows).toContainEqual({
      flow: "broken",
      file: "flows/broken.flow.yaml",
      name: "broken",
      readable: false,
      params: {},
      keepSession: false,
      steps: [],
      tests: [],
      callers: [],
    });
  });

  it("creates, changes and deletes reusable steps", async () => {
    const { path, client } = await opened({});
    const { file } = await client.call("flow.create", {
      path,
      name: "เข้าสู่ระบบ",
      params: { user: null },
      steps: [{ goto: "/login?u=${user}" }],
    });
    const read = () => client.call("flow.open", { path, file });
    const flow = await read();
    expect(flow).toMatchObject({
      file,
      name: "เข้าสู่ระบบ",
      params: { user: null },
      steps: [{ phase: "steps", step: { goto: "/login?u=${user}" }, line: 5 }],
    });
    const change = {
      path,
      file,
      version: flow.version,
      name: "login",
      params: {},
      steps: [{ step: { goto: "/in" } }],
    };
    const saved = await client.call("flow.save", change);
    expect(await read()).toMatchObject({ ...saved, name: "login", params: {} });
    await expect(client.call("flow.save", change)).rejects.toMatchObject({
      reason: "fileChanged",
    });
    await client.call("flow.keepSession", {
      path,
      file,
      version: saved.version,
      keep: true,
    });
    expect((await read()).text).toContain("keepSession: true");
    await client.call("flow.delete", { path, file });
    await expect(read()).rejects.toThrow();
  });
});
