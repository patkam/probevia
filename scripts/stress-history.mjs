import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import * as core from "../packages/core/dist/index.js";

const project = resolve("examples/demo-shop");
const [folder] = (await readdir(join(project, "probevia-results"))).filter(
  (n) => /^\d{8}-/.test(n),
);
const source = join(project, "probevia-results", folder);
const seen = new Map();
let bad = 0;
const end = Date.now() + 60_000;
let rounds = 0;
while (Date.now() < end) {
  rounds += 1;
  const dir = await mkdtemp(join(tmpdir(), "stress-"));
  const results = join(dir, "probevia-results");
  await mkdir(join(results, folder), { recursive: true });
  const note = (what) => (error) => {
    const key = `${what}: ${error.code} ${error.errcode} ${error.message}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  };
  const from = new Date(Date.now() - 6 * 864e5);
  const read = () => [
    core.readOverview(project, results, from).catch(note("overview")),
    core.listRuns(results, {}, { limit: 4 }).catch(note("runs")),
    core.lastResults(results).catch(note("last")),
  ];
  const early = read();
  await cp(join(source, "results.json"), join(results, folder, "results.json"));
  const record = core.recordRuns(results).catch(note("record"));
  if (rounds % 2) await sleep(Math.random() * 20);
  const late = read();
  await Promise.all([...early, record]);
  const overview = await late[0];
  await Promise.all(late);
  if (overview && (overview.passed !== 1 || overview.failed !== 0)) {
    bad += 1;
    console.log("wrong", JSON.stringify(overview.days));
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(
    () => {},
  );
}
console.log({
  rounds,
  bad,
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
});
console.log(seen);
