import { join } from "node:path";
import {
  configFileName,
  displayPath,
  findFlowUsage,
  flowsFolder,
  insideFlows,
  insideTests,
  isTypeScriptTest,
  loadFlows,
  parseFlow,
  parseTest,
  readConfig,
  readText,
  stepFields,
  toDataSource,
  versionOf,
} from "@probevia/core";
import type { FlowSummary, OpenedFlow, OpenedTest } from "@probevia/protocol";
import type { Scalar, TestFile } from "@probevia/schema";
import { dataColumns, firstRow } from "./data.js";

export async function readYamlTest(
  path: string,
  file: string,
): Promise<TestFile> {
  const full = insideTests(path, file);
  const { test } = parseTest(full, await readText(full));
  const row = await firstRow(path, test);
  return { ...test, variables: { ...test.variables, ...row } };
}

export async function openTest(
  path: string,
  file: string,
): Promise<OpenedTest> {
  const full = insideTests(path, file);
  const text = await readText(full);
  if (isTypeScriptTest(full)) {
    return { written: "typescript", file, source: text };
  }
  const { test, source } = parseTest(full, text);
  return {
    written: "yaml",
    file,
    name: test.name,
    version: versionOf(text),
    text,
    needsReview: test.needsReview ?? false,
    variables: [
      ...Object.keys(test.variables ?? {}),
      ...(await dataColumns(path, test)),
    ],
    ...(test.data === undefined ? {} : { data: toDataSource(test.data) }),
    steps: stepFields.flatMap((phase) =>
      (test[phase] ?? []).map((step, index) => ({
        phase,
        step,
        line: source.positionOf([phase, index]).line,
      })),
    ),
  };
}

export async function openFlow(
  path: string,
  file: string,
): Promise<OpenedFlow> {
  const full = insideFlows(path, file);
  const text = await readText(full);
  const { flow, source } = parseFlow(full, text);
  return {
    file,
    name: flow.name,
    version: versionOf(text),
    text,
    params: flow.params ?? {},
    steps: flow.steps.map((step, index) => ({
      phase: "steps",
      step,
      line: source.positionOf(["steps", index]).line,
    })),
  };
}

export async function listFlows(path: string): Promise<FlowSummary[]> {
  const library = await loadFlows(path);
  if (library.size === 0) return [];
  const { flows } = await findFlowUsage(path);
  const { settings } = await readConfig(join(path, configFileName));
  const kept = settings?.keepSession || [];
  return flows.map(({ flow, file, tests, calledFrom }) => {
    const loaded = library.get(flow)?.loaded?.flow;
    const callers = calledFrom.map((place) => displayPath(place.file, path));
    return {
      flow,
      file: displayPath(file, path),
      name: loaded?.name ?? flow,
      readable: loaded !== undefined,
      params: loaded?.params ?? {},
      keepSession: loaded?.keepSession ?? kept.includes(flow),
      steps: loaded?.steps ?? [],
      tests: tests.map((test) => displayPath(test, path)),
      callers: [...new Set(callers)].filter((caller) =>
        caller.startsWith(`${flowsFolder}/`),
      ),
    };
  });
}

const placeholder = /\$\{([^}]*)\}/g;

export async function callerOfFlow(
  path: string,
  file: string,
): Promise<Pick<TestFile, "target"> & { variables: Record<string, Scalar> }> {
  const { params } = await openFlow(path, file);
  const { flows } = await findFlowUsage(path);
  const usage = flows.find((flow) => displayPath(flow.file, path) === file);
  const caller = usage?.tests.find((test) => !isTypeScriptTest(test));
  const test = caller
    ? parseTest(caller, await readText(caller)).test
    : undefined;
  const call = stepFields
    .flatMap((phase) => test?.[phase] ?? [])
    .find((step) => "use" in step && step.use === usage?.flow);
  const given = call && "use" in call ? call.with : undefined;
  const own = {
    ...test?.variables,
    ...(test && (await firstRow(path, test))),
  };
  const filled = (value: Scalar) =>
    String(value).replace(placeholder, (written, name: string) =>
      String(own[name] ?? written),
    );
  const values = Object.entries({ ...params, ...given }).map(
    ([name, value]) => [name, filled(value ?? "")] as const,
  );
  return {
    ...(test?.target === undefined ? {} : { target: test.target }),
    variables: { ...own, ...Object.fromEntries(values) },
  };
}
