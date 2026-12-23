import {
  chmod,
  mkdir,
  readdir,
  readFile,
  stat,
  symlink,
} from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { expect, it } from "vitest";
import { readText, replaceFile } from "../src/replace-file.js";
import { project } from "./helpers.js";

it("never shows a half-written file to someone who reads it", async () => {
  const long = (letter: string) => letter.repeat(200_000);
  const cwd = await project({ "a.yaml": long("a") });
  const file = join(cwd, "a.yaml");
  let writing = true;
  const reads = (async () => {
    const seen = new Set<string>();
    while (writing) {
      const text = await readText(file);
      seen.add(`${text[0]}${text.length}`);
      await sleep(1);
    }
    return seen;
  })();
  for (let round = 0; round < 40; round += 1) {
    await replaceFile(file, long(round % 2 ? "a" : "b"));
  }
  writing = false;
  for (const seen of await reads) expect(seen).toMatch(/^[ab]200000$/);
  expect(await readdir(cwd)).not.toContainEqual(expect.stringMatching(/tmp$/));
});

it.skipIf(process.platform === "win32")(
  "keeps a link and the file's permissions",
  async () => {
    const cwd = await project({ "real.yaml": "a" });
    await chmod(join(cwd, "real.yaml"), 0o600);
    await symlink(join(cwd, "real.yaml"), join(cwd, "link.yaml"));
    await replaceFile(join(cwd, "link.yaml"), "b");
    expect(await readFile(join(cwd, "real.yaml"), "utf8")).toBe("b");
    expect((await stat(join(cwd, "real.yaml"))).mode & 0o777).toBe(0o600);
  },
);

it("leaves nothing behind when it cannot write", async () => {
  const cwd = await project({});
  await mkdir(join(cwd, "folder"));
  const before = await readdir(cwd);
  await expect(replaceFile(join(cwd, "folder"), "x")).rejects.toThrow();
  expect(await readdir(cwd)).toEqual(before);
});
