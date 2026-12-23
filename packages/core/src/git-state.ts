import type { GitState } from "@probevia/schema";
import { execa } from "execa";
import type { EnvironmentVariables } from "./variables.js";

const branchVariables = [
  "GITHUB_HEAD_REF",
  "GITHUB_REF_NAME",
  "CI_COMMIT_REF_NAME",
  "BRANCH_NAME",
  "GIT_BRANCH",
];
const timeout = 5000;

export async function readGitState(
  root: string,
  processEnv: EnvironmentVariables,
): Promise<GitState | undefined> {
  const { failed, stdout } = await execa(
    "git",
    ["rev-parse", "HEAD", "--abbrev-ref", "HEAD"],
    { cwd: root, reject: false, timeout, stdin: "ignore" },
  );
  const [commit, name] = stdout?.split("\n") ?? [];
  if (failed || !commit || !name) return undefined;
  const branch =
    name === "HEAD"
      ? branchVariables.map((key) => processEnv[key]).find(Boolean)
      : name;
  return { commit, ...(branch === undefined ? {} : { branch }) };
}
