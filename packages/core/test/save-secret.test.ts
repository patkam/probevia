import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { loadEnvironmentVariables } from "../src/env-files.js";
import { SecretRegistry, saveSecret } from "../src/index.js";
import { failure, project } from "./helpers.js";

const name = "QA_PASSWORD";

const valuesIn = (dir: string) =>
  loadEnvironmentVariables(dir, undefined, {}, new SecretRegistry());

it("keeps any password as typed, in a file that git ignores", async () => {
  const values = [
    "a b#1",
    "it's",
    "`it's`",
    'a"b\\n',
    " ends with space ",
    "$1",
  ];
  for (const value of values) {
    const dir = await project();
    await saveSecret(dir, { name, value }, {});
    expect(await valuesIn(dir)).toEqual({ [name]: value });
    const ignored = await readFile(join(dir, ".gitignore"), "utf8");
    expect(ignored).toContain(".env\n");
    if (process.platform !== "win32") {
      expect((await stat(join(dir, ".env"))).mode & 0o777).toBe(0o600);
    }
  }
});

it("changes only the line of that name", async () => {
  const dir = await project({
    ".env": `# ของทีม\r\n${name}=old # เดิม\r\nQA_EMAIL=a@example.com`,
  });
  await saveSecret(dir, { name, value: "new" }, {});
  await saveSecret(dir, { name: "QA_TOKEN", value: "t" }, {});
  expect(await readFile(join(dir, ".env"), "utf8")).toBe(
    `# ของทีม\r\n${name}='new'\r\nQA_EMAIL=a@example.com\nQA_TOKEN='t'\n`,
  );
});

it("replaces a value of several lines", async () => {
  const dir = await project({ ".env": `${name}="a\nb"\nQA_USER=c\n` });
  await saveSecret(dir, { name, value: "new" }, {});
  expect(await readFile(join(dir, ".env"), "utf8")).toBe(
    `${name}='new'\nQA_USER=c\n`,
  );
});

it("refuses what it cannot write or what would not be used", async () => {
  const text = `${name}=old\n`;
  const dir = await project({ ".env": text });
  const [unwritable] = await failure(() =>
    saveSecret(dir, { name, value: "a'b`c\"d#e" }, {}),
  );
  expect(unwritable?.message).toContain("เปิดไฟล์แล้วแก้เอง");
  const [unused] = await failure(() =>
    saveSecret(dir, { name, value: "new" }, { [name]: "x" }),
  );
  expect(unused?.message).toContain("environment variable");
  expect(await readFile(join(dir, ".env"), "utf8")).toBe(text);
});

it("passes on an .env that cannot be read", async () => {
  const dir = await project({ ".env/file": "x" });
  await expect(saveSecret(dir, { name, value: "new" }, {})).rejects.toThrow(
    "EISDIR",
  );
});

it("keeps the value of one environment in a file of its own", async () => {
  const dir = await project({ ".env": `${name}=shared\n` });
  await saveSecret(dir, { name, value: "own", environment: "dev" }, {});
  expect(await readFile(join(dir, ".env"), "utf8")).toBe(`${name}=shared\n`);
  expect(await readFile(join(dir, ".env.dev"), "utf8")).toBe(`${name}='own'\n`);
});

it("refuses a name that would leave the project or go into git", async () => {
  const dir = await project();
  for (const environment of ["example", "Example", "../x", "a/b", "."]) {
    const [problem] = await failure(() =>
      saveSecret(dir, { name, value: "new", environment }, {}),
    );
    expect(problem?.message).toContain("เก็บค่าลับแยกไม่ได้");
  }
});
