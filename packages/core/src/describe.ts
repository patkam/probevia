import { basename, isAbsolute } from "node:path";
import {
  describeLocator,
  type SimpleLocator,
  type Step,
  type StepOf,
  stepNameOf,
} from "@probevia/schema";
import { showBody } from "./mock-body.js";
import { hideIfSecret } from "./secrets.js";

export { describeLocator };

type ExpectAction = StepOf<"expect">["expect"];
type StorageAction = StepOf<"storage">["storage"];

function describeValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(describeValue).join(", ");
  if (value !== null && typeof value === "object") {
    return Object.entries(value)
      .map(([key, item]) => `${key} ${JSON.stringify(item)}`)
      .join(" ");
  }
  return JSON.stringify(value);
}

const checkNames = ["value", "count", "visible", "hidden"] as const;

function describeExpect(action: ExpectAction): string {
  if ("url" in action) return `url ${describeValue(action.url)}`;
  const textIsLocator =
    "text" in action &&
    !["role", "label", "placeholder", "testId", "css"].some(
      (key) => key in action,
    );
  const checks = [
    ...("text" in action && !textIsLocator
      ? [`text ${describeValue(action.text)}`]
      : []),
    ...checkNames.flatMap((name) => {
      const value = (action as Record<string, unknown>)[name];
      if (value === undefined) return [];
      return [value === true ? name : `${name} ${describeValue(value)}`];
    }),
  ];
  const { text: _text, ...withoutText } = action as Record<string, unknown>;
  const locator = (textIsLocator ? action : withoutText) as SimpleLocator;
  return [describeLocator(locator), ...checks].join(" ");
}

function describeStorage(action: StorageAction): string {
  if ("clear" in action) return `clear ${action.type}`;
  const { type, key } = action;
  if ("remove" in action) return `remove ${type} "${key}"`;
  if ("set" in action) {
    return `set ${type} "${key}" = "${hideIfSecret(key, action.value)}"`;
  }
  const checks = Object.entries(action.expect).map(([name, value]) => [
    name,
    typeof value === "string" ? hideIfSecret(key, value) : value,
  ]);
  return `expect ${type} "${key}" ${describeValue(Object.fromEntries(checks))}`;
}

export function describeStep(step: Step): string {
  const name = stepNameOf(step);
  if ("goto" in step) return `goto ${step.goto}`;
  if ("click" in step) return `click ${describeLocator(step.click)}`;
  if ("doubleClick" in step) {
    return `doubleClick ${describeLocator(step.doubleClick)}`;
  }
  if ("hover" in step) return `hover ${describeLocator(step.hover)}`;
  if ("type" in step) {
    return `type "${step.type.text}" → ${describeLocator(step.type.into)}`;
  }
  if ("select" in step) {
    const { from, option } = step.select;
    return `select ${describeValue(option)} → ${describeLocator(from)}`;
  }
  if ("upload" in step) {
    const { into, files } = step.upload;
    return `upload ${describeValue(files)} → ${describeLocator(into)}`;
  }
  if ("press" in step) {
    if (typeof step.press === "string") return `press ${step.press}`;
    const { key, into } = step.press;
    return into ? `press ${key} → ${describeLocator(into)}` : `press ${key}`;
  }
  if ("wait" in step) {
    if (typeof step.wait === "string") return `wait ${step.wait}`;
    const { for: target, state = "visible" } = step.wait;
    return `wait ${describeLocator(target)} ${state}`;
  }
  if ("expect" in step) return `expect ${describeExpect(step.expect)}`;
  if ("screenshot" in step) {
    const { screenshot } = step;
    return `screenshot "${typeof screenshot === "string" ? screenshot : screenshot.name}"`;
  }
  if ("download" in step) return `download "${step.download}"`;
  if ("dialog" in step) {
    const { dialog } = step;
    if (typeof dialog === "string") return `dialog ${dialog}`;
    const { answer, text, message } = dialog;
    return [
      `dialog ${answer}`,
      ...(text === undefined ? [] : [`text ${describeValue(text)}`]),
      ...(message === undefined ? [] : [`message ${describeValue(message)}`]),
    ].join(" ");
  }
  if ("tab" in step) return `tab ${step.tab}`;
  if ("read" in step) {
    return `read ${describeLocator(step.read.from)} → ${step.read.saveAs}`;
  }
  if ("file" in step) {
    const { path, expect } = step.file;
    const shown = isAbsolute(path) ? basename(path) : path;
    return `file "${shown}" ${describeValue(expect)}`;
  }
  if ("mock" in step) {
    const { mock } = step;
    return "preset" in mock
      ? `mock preset "${mock.preset}"`
      : `mock ${mock.route} → ${mock.response}`;
  }
  if ("expectMock" in step) {
    const { route, times, body, ...checks } = step.expectMock;
    return [
      `expectMock ${route}`,
      ...Object.entries(checks).map(
        ([check, value]) => `${check} ${JSON.stringify(value)}`,
      ),
      ...(body === undefined
        ? []
        : [`body ${showBody({ text: "", value: body })}`]),
      ...(times === undefined ? [] : [`times ${times}`]),
    ].join(" ");
  }
  if ("shell" in step) return `shell "${step.shell.run}"`;
  if ("storage" in step) return `storage ${describeStorage(step.storage)}`;
  return name;
}
