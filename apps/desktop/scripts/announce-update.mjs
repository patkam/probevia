import { readFile } from "node:fs/promises";
import { join } from "node:path";

const [signature, url] = process.argv.slice(2);
const root = join(import.meta.dirname, "../../..");
const { version } = JSON.parse(
  await readFile(join(root, "apps/desktop/package.json"), "utf8"),
);
const notes = await readFile(join(root, `docs/releases/${version}.md`), "utf8");

console.log(
  JSON.stringify(
    {
      version,
      notes,
      pub_date: new Date().toISOString(),
      platforms: {
        "windows-x86_64": {
          url,
          signature: (await readFile(signature, "utf8")).trim(),
        },
      },
    },
    null,
    2,
  ),
);
