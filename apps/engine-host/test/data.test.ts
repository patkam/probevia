import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { OpenedTest } from "@probevia/protocol";
import { describe, expect, it } from "vitest";
import { engine, fakeDriver, seenChange, shop } from "./helpers.js";

const file = "tests/find.probe.yaml";
const table = "word,password\nหูฟัง,hunter22\nลำโพง,hunter33\n";
const data = { file: "data/words.csv" };
const text = `name: ค้นหา
variables: { size: 1 }
data: data/words.csv
steps:
  - goto: "/?q=\${word}&p=\${password}"
`;

async function project(files: Record<string, string> = {}) {
  const path = await shop({ [file]: text, [data.file]: table, ...files });
  return { path, ...(await engine()) };
}

describe("test data", () => {
  it("is part of the opened test", async () => {
    const { path, client } = await project();
    const test = await client.call("test.open", { path, file });
    expect(test).toMatchObject({
      data,
      variables: ["size", "word", "password"],
    });
  });

  it("does not stop a test from opening when the file is broken", async () => {
    const { path, client } = await project({ [data.file]: "" });
    const test = await client.call("test.open", { path, file });
    expect(test).toMatchObject({ data, variables: ["size"] });
    await expect(client.call("data.open", { path, data })).rejects.toThrow();
  });

  it("is chosen and removed in the file of the test", async () => {
    const { path, client } = await project();
    const other = { file: "data/a.xlsx", sheet: "one" };
    const dataOf = async () => {
      const test = await client.call("test.open", { path, file });
      return (test as Extract<OpenedTest, { written: "yaml" }>).data;
    };
    await client.call("test.setData", { path, file, data: other });
    expect(await dataOf()).toEqual(other);
    await client.call("test.setData", { path, file, data: null });
    expect(await dataOf()).toBeUndefined();
    expect(await readFile(join(path, file), "utf8")).toBe(
      text.replace("data: data/words.csv\n", ""),
    );
  });

  it("shows and edits a table", async () => {
    const { path, client } = await project();
    expect(await client.call("data.files", { path })).toEqual({
      files: ["data/keywords.csv", data.file],
    });
    const opened = await client.call("data.open", { path, data });
    expect(opened).toEqual({
      file: data.file,
      sheets: [],
      columns: [
        { name: "word", isSecret: false },
        { name: "password", isSecret: true },
      ],
      rows: [
        {
          number: 1,
          line: 2,
          values: { word: "หูฟัง", password: "hunter22" },
        },
        {
          number: 2,
          line: 3,
          values: { word: "ลำโพง", password: "hunter33" },
        },
      ],
      version: expect.any(String),
      readOnly: false,
      growable: true,
    });
    const place = { path, data };
    const changed = await client.call("data.setCell", {
      ...place,
      version: opened.version,
      row: 1,
      column: "word",
      value: "เมาส์",
    });
    const added = await client.call("data.addRow", {
      ...place,
      version: changed.version,
      values: { word: "จอ" },
    });
    await client.call("data.removeRow", {
      ...place,
      version: added.version,
      row: 2,
    });
    expect(await readFile(join(path, data.file), "utf8")).toBe(
      "word,password\nเมาส์,hunter22\nจอ,\n",
    );
    const stale = { ...place, version: opened.version, row: 1 };
    await expect(client.call("data.removeRow", stale)).rejects.toMatchObject({
      reason: "fileChanged",
    });
  });

  it("tells the app when a data file changes", async () => {
    const { path, client, next } = await project();
    await client.call("project.watch", { path });
    const change = () =>
      writeFile(join(path, data.file), "word,password\na,b\n");
    expect(await seenChange(next, change)).toMatchObject({ path });
  });
});

it("runs the test once per row, and keeps their histories apart", async () => {
  const path = await shop({ [file]: text, [data.file]: table });
  const { client, next, events } = await engine({
    driver: fakeDriver(async (step) => {
      if ("goto" in step && step.goto.includes("ลำโพง")) throw new Error("พัง");
    }),
  });
  await client.call("run.start", { path, files: [file], language: "th" });
  const { runId } = await next("runFinished");
  const { tests } = await next("runStarted");
  expect(tests.map(({ row }) => row)).toEqual([
    { number: 1, label: "หูฟัง" },
    { number: 2, label: "ลำโพง" },
  ]);
  expect(JSON.stringify(events)).not.toContain("hunter");
  const test = {
    path,
    file,
    name: "ค้นหา",
    browser: "chromium",
    limit: 5,
  } as const;
  expect(await client.call("test.history", { ...test, row: 1 })).toMatchObject([
    { runId, status: "passed" },
  ]);
  expect(await client.call("test.history", { ...test, row: 2 })).toMatchObject([
    { runId, status: "failed" },
  ]);
  const { tests: listed } = await client.call("tests.list", { path });
  expect(listed[0]?.lastResult?.status).toBe("failed");
});
