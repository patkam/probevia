import { readFile } from "node:fs/promises";
import { join } from "node:path";

const given = process.argv.slice(2);
if (given.length === 0 || given.length % 3 !== 0) {
  throw new Error("give a system, a signature file and a URL for each file");
}
const root = join(import.meta.dirname, "../../..");
const { version } = JSON.parse(
  await readFile(join(root, "apps/desktop/package.json"), "utf8"),
);
const notes = await readFile(join(root, `docs/releases/${version}.md`), "utf8");
const platforms = {};
for (let index = 0; index < given.length; index += 3) {
  const [system, signature, url] = given.slice(index, index + 3);
  platforms[system] = {
    url,
    signature: (await readFile(signature, "utf8")).trim(),
  };
}

console.log(
  JSON.stringify(
    {
      version,
      notes,
      pub_date: new Date().toISOString(),
      platforms,
    },
    null,
    2,
  ),
);
