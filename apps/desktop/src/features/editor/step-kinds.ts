import type { Locator, Step, StepOf } from "@probevia/schema";
import { latestFile } from "./used-variables.js";

export const kindGroups = {
  act: [
    "click",
    "doubleClick",
    "type",
    "press",
    "select",
    "hover",
    "upload",
    "dialog",
    "tab",
  ],
  check: [
    "checkVisible",
    "checkHidden",
    "checkText",
    "checkValue",
    "checkCount",
    "checkUrl",
  ],
  read: ["read"],
  wait: ["waitElement", "waitTime"],
  goto: ["goto"],
  screenshot: ["screenshot"],
  file: ["file"],
  use: ["use"],
  storageSet: ["storageSet"],
  storageCheck: ["storageCheck"],
  mock: ["mock", "expectMock"],
  other: ["storageRemove", "storageClear", "download", "shell"],
} as const;

export type KindGroup = keyof typeof kindGroups;
export type StepKind = (typeof kindGroups)[KindGroup][number];

export const groupNames = Object.keys(kindGroups) as KindGroup[];
export const stepKinds: readonly StepKind[] = groupNames.flatMap(
  (group) => kindGroups[group],
);

export type ExpectAction = StepOf<"expect">["expect"];
type ElementCheck = Exclude<ExpectAction, { url: unknown }>;
export type StorageAction = StepOf<"storage">["storage"];

const checkNames = ["visible", "hidden", "count", "text", "value"] as const;
export type CheckName = (typeof checkNames)[number];
export type Checks = {
  [Name in CheckName]?: Extract<ElementCheck, { role: string }>[Name];
};

const isTextLocator = (action: object) =>
  "text" in action &&
  !["role", "label", "placeholder", "testId", "css"].some(
    (name) => name in action,
  );

export function splitCheck(action: ElementCheck): {
  locator: Locator;
  checks: Checks;
} {
  const own: readonly string[] = isTextLocator(action)
    ? checkNames.filter((name) => name !== "text")
    : checkNames;
  const entries = Object.entries(action);
  return {
    locator: Object.fromEntries(
      entries.filter(([name]) => !own.includes(name)),
    ) as Locator,
    checks: Object.fromEntries(entries.filter(([name]) => own.includes(name))),
  };
}

const needsTextFree = ({ text, value }: Checks) =>
  text !== undefined || value !== undefined;

export function joinCheck(locator: Locator, checks: Checks): ExpectAction {
  if (!needsTextFree(checks) || !("text" in locator)) {
    return { ...locator, ...checks } as ExpectAction;
  }
  const { text, exact: _exact, ...others } = locator;
  return { ...others, role: "button", name: text, ...checks } as ExpectAction;
}

export function kindOf(step: Step): StepKind {
  if ("wait" in step) {
    return typeof step.wait === "string" ? "waitTime" : "waitElement";
  }
  if ("storage" in step) {
    if ("set" in step.storage) return "storageSet";
    if ("expect" in step.storage) return "storageCheck";
    return "remove" in step.storage ? "storageRemove" : "storageClear";
  }
  if ("expect" in step) {
    if ("url" in step.expect) return "checkUrl";
    const { checks } = splitCheck(step.expect);
    if (checks.value !== undefined) return "checkValue";
    if (checks.text !== undefined) return "checkText";
    if (checks.count !== undefined) return "checkCount";
    return checks.hidden ? "checkHidden" : "checkVisible";
  }
  if ("goto" in step) return "goto";
  if ("click" in step) return "click";
  if ("doubleClick" in step) return "doubleClick";
  if ("type" in step) return "type";
  if ("press" in step) return "press";
  if ("select" in step) return "select";
  if ("hover" in step) return "hover";
  if ("upload" in step) return "upload";
  if ("screenshot" in step) return "screenshot";
  if ("use" in step) return "use";
  if ("download" in step) return "download";
  if ("dialog" in step) return "dialog";
  if ("tab" in step) return "tab";
  if ("read" in step) return "read";
  if ("mock" in step) return "mock";
  if ("expectMock" in step) return "expectMock";
  return "file" in step ? "file" : "shell";
}

export function locatorOf(step: Step): Locator | undefined {
  if ("click" in step) return step.click;
  if ("doubleClick" in step) return step.doubleClick;
  if ("hover" in step) return step.hover;
  if ("type" in step) return step.type.into;
  if ("select" in step) return step.select.from;
  if ("upload" in step) return step.upload.into;
  if ("read" in step) return step.read.from;
  if ("press" in step) {
    return typeof step.press === "string" ? undefined : step.press.into;
  }
  if ("wait" in step) {
    return typeof step.wait === "string" ? undefined : step.wait.for;
  }
  if ("screenshot" in step) {
    const { screenshot } = step;
    return typeof screenshot === "object" && "element" in screenshot
      ? screenshot.element
      : undefined;
  }
  if ("expect" in step && !("url" in step.expect)) {
    return splitCheck(step.expect).locator;
  }
  return undefined;
}

export function withLocator(step: Step, locator: Locator): Step {
  if ("click" in step) return { ...step, click: locator };
  if ("doubleClick" in step) return { ...step, doubleClick: locator };
  if ("hover" in step) return { ...step, hover: locator };
  if ("type" in step) return { ...step, type: { ...step.type, into: locator } };
  if ("select" in step) {
    return { ...step, select: { ...step.select, from: locator } };
  }
  if ("upload" in step) {
    return { ...step, upload: { ...step.upload, into: locator } };
  }
  if ("read" in step) return { ...step, read: { ...step.read, from: locator } };
  if ("press" in step) {
    const { press } = step;
    const key = typeof press === "string" ? press : press.key;
    return { ...step, press: { key, into: locator } };
  }
  if ("wait" in step) {
    const { wait } = step;
    return {
      ...step,
      wait: { ...(typeof wait === "string" ? {} : wait), for: locator },
    };
  }
  if ("screenshot" in step) {
    const { screenshot } = step;
    const name = typeof screenshot === "string" ? screenshot : screenshot.name;
    return { ...step, screenshot: { name, area: "element", element: locator } };
  }
  if ("expect" in step && !("url" in step.expect)) {
    const { checks } = splitCheck(step.expect);
    return { ...step, expect: joinCheck(locator, checks) };
  }
  return step;
}

const emptyLocator: Locator = { role: "button", name: "" };
const emptyField: Locator = { label: "" };

export function newStep(kind: StepKind, given?: Locator): Step {
  const element = given ?? emptyLocator;
  const field = given ?? emptyField;
  switch (kind) {
    case "goto":
      return { goto: "" };
    case "click":
      return { click: element };
    case "doubleClick":
      return { doubleClick: element };
    case "hover":
      return { hover: element };
    case "type":
      return { type: { into: field, text: "" } };
    case "press":
      return given
        ? { press: { key: "Enter", into: given } }
        : { press: "Enter" };
    case "select":
      return { select: { from: field, option: "" } };
    case "upload":
      return { upload: { into: field, files: "" } };
    case "dialog":
      return { dialog: "accept" };
    case "tab":
      return { tab: 2 };
    case "read":
      return { read: { from: element, saveAs: "" } };
    case "checkVisible":
      return { expect: joinCheck(element, { visible: true }) };
    case "checkHidden":
      return { expect: joinCheck(element, { hidden: true }) };
    case "checkText":
      return { expect: joinCheck(element, { text: "" }) };
    case "checkValue":
      return { expect: joinCheck(field, { value: "" }) };
    case "checkCount":
      return { expect: joinCheck(element, { count: 1 }) };
    case "checkUrl":
      return { expect: { url: { contains: "" } } };
    case "waitTime":
      return { wait: "2s" };
    case "waitElement":
      return { wait: { for: element, state: "visible" } };
    case "screenshot":
      return { screenshot: { name: "", area: "page" } };
    case "use":
      return { use: "" };
    case "storageSet":
      return {
        storage: { type: "localStorage", key: "", value: "", set: true },
      };
    case "storageCheck":
      return {
        storage: { type: "localStorage", key: "", expect: { equals: "" } },
      };
    case "storageRemove":
      return { storage: { type: "localStorage", key: "", remove: true } };
    case "storageClear":
      return { storage: { type: "localStorage", clear: true } };
    case "mock":
      return { mock: { route: "", response: "" } };
    case "expectMock":
      return { expectMock: { route: "" } };
    case "download":
      return { download: "" };
    case "file":
      return {
        file: { path: latestFile, expect: { exists: true, sizeMin: 1 } },
      };
    case "shell":
      return { shell: { run: "" } };
  }
}

export function changeKind(step: Step, kind: StepKind): Step {
  if (kindOf(step) === kind) return step;
  const { timeout, enabled } = step;
  return {
    ...newStep(kind, locatorOf(step)),
    ...(timeout === undefined ? {} : { timeout }),
    ...(enabled === undefined ? {} : { enabled }),
  };
}

export function withEnabled(step: Step, enabled: boolean): Step {
  const { enabled: _enabled, ...others } = step;
  return (enabled ? others : { ...others, enabled: false }) as Step;
}

export function withTimeout(step: Step, timeout: string): Step {
  const { timeout: _timeout, ...others } = step;
  return (timeout === "" ? others : { ...others, timeout }) as Step;
}
