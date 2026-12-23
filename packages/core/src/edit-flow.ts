import { rm } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type FlowFile, flowFileSchema } from "@probevia/schema";
import { parseDocument, stringify } from "yaml";
import { configFileName } from "./config.js";
import { type Diagnostic, displayPath, ProbeviaError } from "./diagnostics.js";
import { readConfig } from "./edit-config.js";
import {
  cannotEdit,
  type EditedStep,
  editStepList,
  keepingLineEndings,
  readOr,
  type SavedFile,
  saveEdited,
} from "./edit-steps.js";
import { findFlowUsage, flowNameOf, flowSuffix, flowsFolder } from "./flows.js";
import { parseFlow } from "./test-loader.js";
import { writeNewFile } from "./write-test.js";
import { deleteYamlValue, insertYamlAfter, setYamlValue } from "./yaml-edit.js";

export type FlowParams = NonNullable<FlowFile["params"]>;

export interface EditedFlow {
  name: string;
  params: FlowParams;
  steps: readonly EditedStep[];
}

export function insideFlows(root: string, path: string): string {
  const folder = join(root, flowsFolder);
  const file = resolve(root, path);
  const inside = relative(folder, file);
  if (
    inside.startsWith("..") ||
    isAbsolute(inside) ||
    !inside.endsWith(flowSuffix)
  ) {
    throw new ProbeviaError({
      message: `"${path}" ไม่ใช่ไฟล์ reusable steps ใน flows/`,
    });
  }
  return file;
}

function editParams(text: string, former: FlowParams, next: FlowParams) {
  const names = Object.keys(next);
  if (names.length === 0) return deleteYamlValue(text, ["params"]);
  if (!parseDocument(text).has("params")) {
    return insertYamlAfter(
      text,
      "name",
      stringify({ params: next }, { lineWidth: 0, nullStr: "" }),
    );
  }
  const kept = Object.keys(former)
    .filter((name) => !names.includes(name))
    .reduce(
      (current, name) => deleteYamlValue(current, ["params", name]),
      text,
    );
  return names
    .filter((name) => former[name] !== next[name])
    .reduce(
      (current, name) => setYamlValue(current, ["params", name], next[name]),
      kept,
    );
}

const editedFlow = (
  former: FlowFile,
  { name, params, steps }: EditedFlow,
): FlowFile => {
  const { params: _params, ...rest } = former;
  return {
    ...rest,
    name,
    steps: steps.map(({ step }) => step),
    ...(Object.keys(params).length > 0 ? { params } : {}),
  };
};

const isSameFlow = (one: FlowFile, other: FlowFile) =>
  isDeepStrictEqual(
    { ...one, params: one.params ?? {} },
    { ...other, params: other.params ?? {} },
  );

export function editFlow(
  file: string,
  text: string,
  edited: EditedFlow,
): string {
  const { flow } = parseFlow(file, text);
  const { name, params, steps } = edited;
  return keepingLineEndings(text, (plain) => {
    const withSteps = editStepList(plain, flow.steps, "steps", steps);
    const former = flow.params ?? {};
    const withParams = isDeepStrictEqual(former, params)
      ? withSteps
      : editParams(withSteps, former, params);
    const written =
      name === flow.name
        ? withParams
        : setYamlValue(withParams, ["name"], name);
    if (!isSameFlow(parseFlow(file, written).flow, editedFlow(flow, edited))) {
      throw cannotEdit(file);
    }
    return written;
  });
}

export async function saveFlow(
  root: string,
  path: string,
  version: string,
  edited: EditedFlow,
  earlier?: string,
): Promise<SavedFile> {
  const file = insideFlows(root, path);
  return saveEdited(file, version, (text) => {
    if (earlier !== undefined) {
      const wanted = editedFlow(parseFlow(file, text).flow, edited);
      const former = readOr(() => parseFlow(file, earlier).flow);
      if (former && isSameFlow(former, wanted)) return earlier;
    }
    return editFlow(file, text, edited);
  });
}

export async function setKeepSession(
  root: string,
  path: string,
  version: string,
  keep: boolean,
): Promise<SavedFile> {
  const file = insideFlows(root, path);
  return saveEdited(file, version, (text) => {
    const { flow } = parseFlow(file, text);
    if (flow.keepSession === keep) return text;
    return keepingLineEndings(text, (plain) =>
      flow.keepSession === undefined
        ? insertYamlAfter(
            plain,
            flow.params ? "params" : "name",
            `keepSession: ${keep}\n`,
          )
        : setYamlValue(plain, ["keepSession"], keep),
    );
  });
}

export async function writeNewFlow(
  root: string,
  flow: FlowFile,
): Promise<string> {
  const { name, params = {}, keepSession, steps } = flowFileSchema.parse(flow);
  const text = stringify(
    {
      name,
      ...(Object.keys(params).length > 0 ? { params } : {}),
      ...(keepSession === undefined ? {} : { keepSession }),
      steps,
    },
    { lineWidth: 0, nullStr: "" },
  );
  return writeNewFile(join(root, flowsFolder), name, flowSuffix, text);
}

export async function deleteFlow(root: string, path: string): Promise<void> {
  const file = insideFlows(root, path);
  const wanted = flowNameOf(root, file);
  const { flows, unreadable } = await findFlowUsage(root);
  const usage = flows.find(({ flow }) => flow === wanted);
  const callers = new Set([
    ...(usage?.tests ?? []),
    ...(usage?.calledFrom.map((position) => position.file) ?? []),
  ]);
  if (callers.size > 0) {
    const listed = [...callers].map((caller) => displayPath(caller, root));
    throw new ProbeviaError({
      message: `ลบ reusable steps นี้ไม่ได้ เพราะยังถูกเรียกใช้ใน ${listed.join(", ")}`,
    });
  }
  const broken = unreadable.filter((problem) => problem.file !== file);
  if (broken.length > 0) {
    throw new ProbeviaError([
      {
        message:
          "ยังลบไม่ได้ เพราะอ่านบางไฟล์ไม่ได้ จึงไม่รู้ว่าไฟล์นั้นเรียกใช้อยู่ไหม แก้ไฟล์นี้ก่อน",
      },
      ...broken,
    ] satisfies Diagnostic[]);
  }
  const config = join(root, configFileName);
  const { settings } = await readConfig(config);
  const kept = settings?.keepSession || [];
  if (kept.includes(wanted)) {
    throw new ProbeviaError({
      file: config,
      message: "ลบ reusable steps นี้ไม่ได้ เพราะยังอยู่ใน keepSession",
    });
  }
  await rm(file);
}
