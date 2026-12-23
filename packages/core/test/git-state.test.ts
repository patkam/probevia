import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import { readGitState } from "../src/git-state.js";
import { project } from "./helpers.js";

it("reads the commit and the branch, also where CI has no branch", async () => {
  const dir = await project({ "a.txt": "a" });
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  expect(await readGitState(dir, {})).toBeUndefined();
  git("init", "-q", "-b", "งาน/a");
  expect(await readGitState(dir, {})).toBeUndefined();
  git("add", "-A");
  const person = ["-c", "user.name=a", "-c", "user.email=a@example.com"];
  git(...person, "commit", "-q", "--no-verify", "-m", "a");
  const commit = git("rev-parse", "HEAD");
  expect(await readGitState(dir, {})).toEqual({ commit, branch: "งาน/a" });
  git("checkout", "-q", "--detach");
  expect(await readGitState(dir, {})).toEqual({ commit });
  expect(await readGitState(dir, { GITHUB_REF_NAME: "main" })).toEqual({
    commit,
    branch: "main",
  });
});
