import { readFile } from "node:fs/promises";
import { type Browser, isEnabled, type Step } from "@probevia/schema";
import { type Diagnostic, displayPath, ProbeviaError } from "./diagnostics.js";
import { discoverTests, isTypeScriptTest, testFileName } from "./discover.js";
import { suiteOf } from "./edit-test.js";
import { findFlowUsage, loadFlows } from "./flows.js";
import { parseTest, type StepField, stepFields } from "./test-loader.js";
import { TypeScriptFile } from "./typescript-source.js";

export interface SurveyedTest {
  file: string;
  suite: string;
  name: string;
  tags: string[];
  browsers?: Browser[];
  steps?: { phase: StepField; step: Step }[];
  written: "yaml" | "typescript";
  needsReview: boolean;
  runsCommands: boolean;
}

export interface TestSurvey {
  tests: SurveyedTest[];
  problems: Diagnostic[];
}

const usesShell = (steps: readonly Step[] = []) =>
  steps.some((step) => "shell" in step && isEnabled(step));

async function survey(root: string, file: string): Promise<SurveyedTest[]> {
  const text = await readFile(file, "utf8");
  const place = { file: displayPath(file, root), suite: suiteOf(root, file) };
  if (isTypeScriptTest(file)) {
    const source = new TypeScriptFile(file, text);
    const runsCommands = source.usesStep("shell");
    return source.outline().map(({ name, tags }) => ({
      ...place,
      name: name ?? testFileName(file),
      tags,
      written: "typescript",
      needsReview: false,
      runsCommands,
    }));
  }
  const { test } = parseTest(file, text);
  const steps = stepFields.flatMap((phase) =>
    (test[phase] ?? []).map((step) => ({ phase, step })),
  );
  return [
    {
      ...place,
      name: test.name,
      tags: test.tags ?? [],
      ...(test.browsers ? { browsers: test.browsers } : {}),
      steps,
      written: "yaml",
      needsReview: test.needsReview ?? false,
      runsCommands: usesShell(steps.map(({ step }) => step)),
    },
  ];
}

export async function surveyTests(root: string): Promise<TestSurvey> {
  const files = await discoverTests(root, root, undefined);
  const problems: Diagnostic[] = [];
  const found = await Promise.all(
    files.map((file) =>
      survey(root, file).catch((error: unknown) => {
        if (!(error instanceof ProbeviaError)) throw error;
        problems.push(...error.diagnostics);
        return [];
      }),
    ),
  );
  const library = await loadFlows(root);
  const { flows } = await findFlowUsage(root);
  const throughFlows = new Set(
    flows
      .filter(({ flow }) => usesShell(library.get(flow)?.loaded?.flow.steps))
      .flatMap(({ tests }) => tests)
      .map((file) => displayPath(file, root)),
  );
  return {
    tests: found.flat().map((test) => ({
      ...test,
      runsCommands: test.runsCommands || throughFlows.has(test.file),
    })),
    problems,
  };
}
