import { writeFile } from "node:fs/promises";
import { fetchReleases, releasesFile } from "../src/releases.ts";

const releases = await fetchReleases({
  token: process.env.GITHUB_TOKEN,
  required: Boolean(process.env.VERCEL),
});
await writeFile(releasesFile, `${JSON.stringify(releases, null, 2)}\n`);
console.log(`พบ ${releases.length} release`);
