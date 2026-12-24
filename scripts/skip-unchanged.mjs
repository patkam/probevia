import { spawnSync } from "node:child_process";

const { VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: current } =
  process.env;

const askedToRebuild = previous === current;
const unchanged = () =>
  spawnSync("git", [
    "diff",
    "--quiet",
    previous,
    "HEAD",
    "--",
    ...process.argv.slice(2),
  ]).status === 0;

process.exitCode = previous && !askedToRebuild && unchanged() ? 0 : 1;
