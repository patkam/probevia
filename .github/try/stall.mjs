import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [root, only] = process.argv.slice(2);
function* files(dir, name) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p, name);
    else if (name.test(e.name)) yield p;
  }
}
for (const file of files(root, /^results\.json$/)) {
  const text = readFileSync(file, "utf8");
  const r = JSON.parse(text);
  if (process.env.SHAPE)
    console.log(Object.keys(r), JSON.stringify(r).slice(0, 1500));
}
for (const har of files(root, /\.har$/)) {
  if (only && !har.includes(only)) continue;
  console.log("HAR", har);
  for (const e of JSON.parse(readFileSync(har, "utf8")).log.entries)
    console.log(
      e.startedDateTime,
      Math.round(e.time),
      e.request.method,
      e.request.url,
      e.response.status,
      JSON.stringify(e.timings),
    );
}
