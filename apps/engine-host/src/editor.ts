import { readFile } from "node:fs/promises";
import {
  insideTests,
  isTypeScriptTest,
  loadFlows,
  parseTest,
  stepFields,
  versionOf,
} from "@probevia/core";
import type { FlowSummary, OpenedTest } from "@probevia/protocol";
import type { TestFile } from "@probevia/schema";

export async function readYamlTest(
  path: string,
  file: string,
): Promise<TestFile> {
  const full = insideTests(path, file);
  return parseTest(full, await readFile(full, "utf8")).test;
}

export async function openTest(
  path: string,
  file: string,
): Promise<OpenedTest> {
  const full = insideTests(path, file);
  const text = await readFile(full, "utf8");
  if (isTypeScriptTest(full)) {
    return { written: "typescript", file, source: text };
  }
  const { test, source } = parseTest(full, text);
  return {
    written: "yaml",
    file,
    name: test.name,
    version: versionOf(text),
    needsReview: test.needsReview ?? false,
    variables: Object.keys(test.variables ?? {}),
    steps: stepFields.flatMap((phase) =>
      (test[phase] ?? []).map((step, index) => ({
        phase,
        step,
        line: source.positionOf([phase, index]).line,
      })),
    ),
  };
}

export async function listFlows(path: string): Promise<FlowSummary[]> {
  const library = await loadFlows(path);
  return [...library].map(([flow, { loaded }]) => ({
    flow,
    name: loaded?.flow.name ?? flow,
    params: loaded?.flow.params ?? {},
    steps: loaded?.flow.steps ?? [],
  }));
}
