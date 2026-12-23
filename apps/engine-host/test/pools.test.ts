import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { engine, shop } from "./helpers.js";

const file = "tests/a.probe.yaml";

async function withPool(text: string) {
  const { client, next } = await engine();
  const path = await shop({
    "pools/dev/phone.csv": text,
    [file]: 'name: a\nsteps:\n  - goto: "/${pool.phone.number}"\n',
  });
  const place = { path, pool: "phone" };
  const states = async () =>
    (await client.call("pool.rows", place)).map(({ status }) => status);
  const start = () =>
    client.call("run.start", { path, files: [file], language: "th" });
  return { client, next, path, place, states, start };
}

it("shows pools and their rows while tests use them", async () => {
  const { client, next, path, states, start } = await withPool(
    "number,password\n1,secret-one\n2,secret-two\n",
  );
  expect(await client.call("pool.list", { path })).toEqual([
    {
      name: "phone",
      file: join(path, "pools/dev/phone.csv"),
      columns: [
        { name: "number", secret: false },
        { name: "password", secret: true },
      ],
      available: 2,
      reserved: 0,
      used: 0,
      warnAt: 5,
      problems: [],
    },
  ]);
  const { runId } = await start();
  await next("runFinished");
  expect(await states()).toEqual(["used", "available"]);
  const [row] = await client.call("pool.rows", { path, pool: "phone" });
  expect(row).toMatchObject({
    runId,
    testFile: file,
    values: { number: "1", password: null },
  });
});

it("refuses a run when no row is left, until rows are added", async () => {
  const { client, next, path, place, start } = await withPool("number\n");
  await expect(start()).rejects.toMatchObject({
    reason: "poolShort",
    problems: [{ file: join(path, "pools/dev/phone.csv") }],
  });
  const added = await client.call("pool.import", {
    ...place,
    source: { text: "number\n1\n1\n" },
  });
  expect(added).toMatchObject({ added: 1, repeated: 0 });
  await start();
  await next("runFinished");
});

it("keeps when to warn in the project, and releases only reserved rows", async () => {
  const { client, path, place } = await withPool("number\n1\n");
  await client.call("pool.setWarnAt", { path, pool: "phone", warnAt: 20 });
  const [pool] = await client.call("pool.list", { path });
  expect(pool?.warnAt).toBe(20);
  expect(await readFile(join(path, "probevia.config.yaml"), "utf8")).toContain(
    "warnAt: 20",
  );
  const [row] = await client.call("pool.rows", place);
  const rows = [row?.key ?? ""];
  expect(await client.call("pool.release", { ...place, rows })).toEqual({
    released: 0,
  });
  const staging = { path, environment: "staging" };
  expect(await client.call("pool.list", staging)).toEqual([]);
});
