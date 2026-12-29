import {
  type Locator,
  type Step,
  stepNameOf,
  stepNames,
} from "@probevia/schema";
import { describe, expect, it } from "vitest";
import {
  currentDraft,
  type Draft,
  draftFrom,
  isCompleteStep,
  withLineSelected,
  withMovedStep,
  withoutStep,
  withPhase,
  withSelected,
  withStep,
  withSteps,
} from "../src/app/draft-model.js";
import {
  nameOf,
  wayOf,
  withExact,
  withName,
  withRole,
  withWay,
} from "../src/features/editor/locator-ways.js";
import {
  changeKind,
  kindOf,
  locatorOf,
  newStep,
  stepKinds,
  withEnabled,
  withLocator,
  withTimeout,
} from "../src/features/editor/step-kinds.js";
import { savedBy, variablesIn } from "../src/features/editor/used-variables.js";
import { visibleStep } from "../src/features/inspector/picked-steps.js";

const opened = {
  written: "yaml" as const,
  file: "tests/a.probe.yaml",
  name: "a",
  version: "1",
  text: "name: a\n",
  needsReview: false,
  variables: [],
  steps: [
    { phase: "beforeEach" as const, step: { goto: "/" }, line: 4 },
    { phase: "steps" as const, step: { goto: "/a" }, line: 6 },
    { phase: "steps" as const, step: { goto: "/b" }, line: 8 },
    { phase: "steps" as const, step: { goto: "/c" }, line: 10 },
  ],
};

const shown = ({ steps }: Draft) =>
  steps.map(({ phase, step }) => `${phase} ${"goto" in step && step.goto}`);

describe("drafts", () => {
  const draft = draftFrom(opened);

  it("finds the step written on a line, also after it moved", () => {
    const picked = (from: Draft, line: number) =>
      withLineSelected(from, opened, line).selected;
    expect(picked(draft, 8)).toBe("steps:1");
    expect(picked(draft, 4)).toBe("beforeEach:0");
    expect(picked(draft, 99)).toBe(draft.selected);
    const steps = draft.steps.filter(({ id }) => id !== "steps:1");
    expect(picked({ ...draft, steps }, 10)).toBe("steps:2");
    expect(picked({ ...draft, steps }, 8)).toBe(draft.selected);
  });

  it("starts at the first step of the test", () => {
    expect(draft.selected).toBe("steps:0");
    expect(draftFrom({ ...opened, steps: [] }).selected).toBeUndefined();
  });

  it("adds steps after the one picked and selects the last", () => {
    const picked = withSelected(draft, "steps:0");
    const added = withSteps(picked, [{ goto: "/x" }, { goto: "/y" }]);
    expect(shown(added)).toEqual([
      "beforeEach /",
      "steps /a",
      "steps /x",
      "steps /y",
      "steps /b",
      "steps /c",
    ]);
    expect(added.steps.find(({ id }) => id === added.selected)?.step).toEqual({
      goto: "/y",
    });
    expect(withSteps(draft, [])).toBe(draft);
  });

  it("adds to the end of the test until a step is picked", () => {
    const after = { phase: "afterEach" as const, step: { goto: "/out" } };
    const steps = [...opened.steps, after];
    const untouched = draftFrom({ ...opened, steps });
    const { selected: _selected, ...unselected } = untouched;
    for (const from of [
      untouched,
      unselected,
      withoutStep(untouched, "steps:0"),
      currentDraft(untouched, { ...opened, steps, version: "2" }),
    ]) {
      const added = withSteps(from, [{ goto: "/x" }]);
      expect(shown(added).slice(-2)).toEqual(["steps /x", "afterEach /out"]);
      const more = withSteps(added, [{ goto: "/y" }]);
      expect(shown(more).slice(-2)).toEqual(["steps /y", "afterEach /out"]);
    }
  });

  it("moves inside one part and between parts", () => {
    expect(shown(withMovedStep(draft, "steps:2", 0))).toEqual([
      "beforeEach /",
      "steps /c",
      "steps /a",
      "steps /b",
    ]);
    expect(withMovedStep(draft, "none", 0)).toBe(draft);
    const moved = withPhase(draft, "steps:0", "afterEach");
    expect(shown(moved).at(-1)).toBe("afterEach /a");
    expect(moved.steps.at(-1)?.from).toBeUndefined();
    expect(withPhase(draft, "steps:0", "steps")).toBe(draft);
  });

  it("selects a neighbour of the removed step", () => {
    expect(withoutStep(draft, "steps:0").selected).toBe("steps:1");
    expect(withoutStep(draft, "steps:2").selected).toBe("steps:0");
    const single = draftFrom({ ...opened, steps: opened.steps.slice(1, 2) });
    expect(withoutStep(single, "steps:0")).not.toHaveProperty("selected");
  });

  it("takes a changed file only when nothing is unsaved", () => {
    const changed = {
      ...opened,
      version: "2",
      steps: opened.steps.slice(0, 2),
    };
    const selected = withSelected(draft, "beforeEach:0");
    expect(currentDraft(undefined, changed).version).toBe("2");
    expect(currentDraft(selected, changed)).toMatchObject({
      version: "2",
      selected: "beforeEach:0",
    });
    const gone = withSelected(draft, "steps:2");
    expect(currentDraft(gone, changed).selected).toBe("steps:0");
    const edited = withStep(draft, "steps:0", { goto: "/z" });
    expect(currentDraft(edited, changed)).toBe(edited);
    const undone = withStep(edited, "steps:0", { goto: "/a" });
    expect(currentDraft(undone, changed).version).toBe("2");
  });
});

const save: Locator = {
  role: "button",
  name: "Save",
  exact: true,
  fallback: [{ css: "#save" }],
};

it("checks that an element is seen only by the name people see", () => {
  const seen = { role: "button", name: "Save", exact: true };
  expect(visibleStep({ locator: save })).toEqual({
    expect: { ...seen, visible: true },
  });
  const byId: Locator = { testId: "save", fallback: [{ css: "#save" }] };
  expect(visibleStep({ locator: byId })).toEqual({
    expect: { ...byId, visible: true },
  });
});

describe("kinds of steps", () => {
  it("can make every step of the format", () => {
    expect(new Set(stepKinds.map((kind) => stepNameOf(newStep(kind))))).toEqual(
      new Set(stepNames),
    );
  });

  it.each(stepKinds)("knows a new %s step again", (kind) => {
    expect(kindOf(newStep(kind))).toBe(kind);
    expect(kindOf(changeKind({ click: save }, kind))).toBe(kind);
  });

  it("keeps the element, the timeout and the switch on another action", () => {
    const step: Step = { click: save, timeout: "9s", enabled: false };
    for (const kind of stepKinds) {
      const changed = changeKind(step, kind);
      expect(changed.timeout).toBe("9s");
      expect(changed.enabled).toBe(false);
      const element = locatorOf(changed);
      if (element) expect(element).toEqual(save);
    }
    expect(changeKind(step, "click")).toBe(step);
  });

  it.each(stepKinds)("changes the element of a %s step", (kind) => {
    const step = newStep(kind, save);
    const other: Locator = { label: "Other", fallback: [{ css: "#other" }] };
    const changed = withLocator(step, other);
    const takesElement =
      locatorOf(step) !== undefined ||
      kind === "screenshot" ||
      kind === "waitTime";
    if (takesElement) expect(locatorOf(changed)).toEqual(other);
    else expect(changed).toEqual(step);
  });

  it("gives an element to steps that had none", () => {
    expect(withLocator({ press: "Enter" }, save)).toEqual({
      press: { key: "Enter", into: save },
    });
    expect(withLocator({ screenshot: "a" }, save)).toEqual({
      screenshot: { name: "a", area: "element", element: save },
    });
    expect(locatorOf({ screenshot: "a" })).toBeUndefined();
    expect(locatorOf({ screenshot: { name: "a", area: "page" } })).toBe(
      undefined,
    );
  });

  it("does not mix up text to find by and text to check", () => {
    const step: Step = {
      expect: { text: "Hello", exact: true, visible: true },
    };
    expect(kindOf(step)).toBe("checkVisible");
    expect(locatorOf(step)).toEqual({ text: "Hello", exact: true });
    const checked = changeKind(step, "checkText");
    expect(checked).toEqual({
      expect: { role: "button", name: "Hello", text: "" },
    });
    expect(isCompleteStep(checked)).toBe(true);
    expect(kindOf(checked)).toBe("checkText");
  });

  it("names a check after its strongest part", () => {
    const row = { testId: "row" };
    expect(kindOf({ expect: { ...row, count: 1, visible: true } })).toBe(
      "checkCount",
    );
    expect(kindOf({ expect: { ...row, text: "a", value: "b" } })).toBe(
      "checkValue",
    );
    expect(kindOf({ expect: row })).toBe("checkVisible");
  });

  it("writes only what differs from the default", () => {
    expect(withEnabled({ goto: "/", enabled: false }, true)).toEqual({
      goto: "/",
    });
    expect(withTimeout({ goto: "/", timeout: "1s" }, "")).toEqual({
      goto: "/",
    });
  });
});

describe("ways to find an element", () => {
  it("keeps the name and the spare ways when the way changes", () => {
    const fallback = [{ css: "#save" }];
    expect(withWay(save, "text")).toEqual({
      text: "Save",
      exact: true,
      fallback,
    });
    expect(withWay(save, "testId")).toEqual({ testId: "Save", fallback });
    expect(withWay({ placeholder: "Find" }, "role")).toEqual({
      role: "button",
      name: "Find",
    });
  });

  it("asks for a name only where it is needed", () => {
    expect(withRole({ role: "button", name: "" }, "listitem")).toEqual({
      role: "listitem",
    });
    expect(withName({ role: "dialog", name: "a" }, "")).toEqual({
      role: "dialog",
    });
    expect(withName({ role: "link", name: "a" }, "")).toEqual({
      role: "link",
      name: "",
    });
  });

  it("reads every way", () => {
    const ways: Locator[] = [
      { role: "button", name: "x" },
      { text: "x" },
      { label: "x" },
      { placeholder: "x" },
      { testId: "x" },
      { css: "x" },
    ];
    for (const locator of ways) {
      expect(nameOf(locator)).toBe("x");
      expect(withWay({ css: "x" }, wayOf(locator))).toEqual(locator);
    }
    expect(nameOf({ role: "alert" })).toBe("");
    expect(withExact({ text: "x" }, true)).toEqual({ text: "x", exact: true });
    expect(withExact({ text: "x", exact: true }, false)).toEqual({ text: "x" });
  });
});

it("finds the variables that a step uses and saves", () => {
  expect(
    variablesIn({ a: ["${x} ${y}", 1, null], b: { c: "$${z} ${x}" } }),
  ).toEqual(["x", "y"]);
  expect(savedBy({ download: "a.csv" })).toEqual(["lastDownload"]);
  expect(savedBy({ shell: { run: "ls", saveAs: "out" } })).toEqual(["out"]);
  expect(savedBy({ shell: { run: "ls" } })).toEqual([]);
  expect(savedBy({ read: { from: save, saveAs: "order" } })).toEqual(["order"]);
});
