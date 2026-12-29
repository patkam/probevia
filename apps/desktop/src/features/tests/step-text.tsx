import type { Locator, SimpleLocator, Step, StepOf } from "@probevia/schema";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Tooltip } from "../../components/ui/tooltip.js";
import type en from "../../i18n/en/steps.json";
import { latestFile, variablesIn } from "../editor/used-variables.js";
import { useVariableText } from "../editor/variable-states.js";
import { type FlowName, type FlowNames, useFlowNames } from "./flow-names.js";

type Keys<Tree, Prefix extends string = ""> = {
  [Name in keyof Tree & string]: Tree[Name] extends string
    ? `${Prefix}${Name}`
    : Keys<Tree[Name], `${Prefix}${Name}.`>;
}[keyof Tree & string];

type SentenceKey = Keys<typeof en>;

export interface Sentence {
  key: SentenceKey;
  values: Record<string, string | Sentence>;
}

type ExpectAction = StepOf<"expect">["expect"];
type Matcher = string | { equals: string } | { contains: string };

const knownRoles = {
  button: "target.button",
  link: "target.link",
  textbox: "target.textbox",
  searchbox: "target.textbox",
  spinbutton: "target.textbox",
  combobox: "target.textbox",
  heading: "target.heading",
  checkbox: "target.checkbox",
} as const;

export function targetSentence(locator: SimpleLocator | Locator): Sentence {
  if ("role" in locator) {
    const { role, name } = locator;
    if (name === undefined) return { key: "target.roleOnly", values: { role } };
    return Object.hasOwn(knownRoles, role)
      ? { key: knownRoles[role as keyof typeof knownRoles], values: { name } }
      : { key: "target.role", values: { role, name } };
  }
  if ("label" in locator) {
    return { key: "target.field", values: { name: locator.label } };
  }
  if ("placeholder" in locator) {
    return { key: "target.field", values: { name: locator.placeholder } };
  }
  if ("testId" in locator) {
    return { key: "target.testId", values: { name: locator.testId } };
  }
  if ("css" in locator) {
    return { key: "target.css", values: { name: locator.css } };
  }
  return { key: "target.text", values: { name: locator.text } };
}

const listed = (value: string | readonly string[]) =>
  typeof value === "string" ? value : value.join(", ");

function textCheck(
  kind: "text" | "value",
  matcher: Matcher,
  target: Sentence,
): Sentence {
  const [way, text] =
    typeof matcher === "string"
      ? (["Equals", matcher] as const)
      : "equals" in matcher
        ? (["Equals", matcher.equals] as const)
        : (["Contains", matcher.contains] as const);
  return { key: `check.${kind}${way}`, values: { target, text } };
}

function countCheck(
  count: number | { min?: number | undefined; max?: number | undefined },
  target: Sentence,
): Sentence {
  if (typeof count === "number") {
    return { key: "check.count", values: { target, number: String(count) } };
  }
  const { min, max } = count;
  if (min !== undefined && max !== undefined) {
    const values = { target, number: String(min), most: String(max) };
    return { key: "check.countBetween", values };
  }
  return min === undefined
    ? { key: "check.countMax", values: { target, number: String(max) } }
    : { key: "check.countMin", values: { target, number: String(min) } };
}

function checkSentences(action: ExpectAction): Sentence[] {
  if ("url" in action) {
    const { url } = action;
    if (typeof url === "string") {
      return [{ key: "check.urlEquals", values: { url } }];
    }
    if ("equals" in url) {
      return [{ key: "check.urlEquals", values: { url: url.equals } }];
    }
    return "contains" in url
      ? [{ key: "check.urlContains", values: { url: url.contains } }]
      : [{ key: "check.urlMatches", values: { url: url.matches } }];
  }
  const target = targetSentence(action as Locator);
  const checks: Sentence[] = [];
  if ("text" in action && typeof action.text !== "undefined") {
    const isLocator = target.key === "target.text";
    if (!isLocator) checks.push(textCheck("text", action.text, target));
  }
  if ("value" in action && action.value !== undefined) {
    checks.push(textCheck("value", action.value, target));
  }
  if (action.count !== undefined) checks.push(countCheck(action.count, target));
  if (action.hidden) checks.push({ key: "check.hidden", values: { target } });
  if (action.visible || checks.length === 0) {
    checks.push({ key: "check.visible", values: { target } });
  }
  return checks;
}

function storageSentence(action: StepOf<"storage">["storage"]): Sentence {
  const { type } = action;
  if ("clear" in action) return { key: "storage.clear", values: { type } };
  const values = { type, key: action.key };
  if ("remove" in action) return { key: "storage.remove", values };
  if ("set" in action) {
    return { key: "storage.set", values: { ...values, value: action.value } };
  }
  const { expect } = action;
  if ("equals" in expect) {
    const { equals } = expect;
    return { key: "storage.equals", values: { ...values, value: equals } };
  }
  if ("contains" in expect) {
    const { contains } = expect;
    return { key: "storage.contains", values: { ...values, value: contains } };
  }
  return { key: expect.exists ? "storage.exists" : "storage.missing", values };
}

function fileSentences({ path, expect }: StepOf<"file">["file"]): Sentence[] {
  const { exists, sizeMin, sizeMax, contains, sha256 } = expect;
  const file: Sentence =
    path === latestFile
      ? { key: "file.latest", values: {} }
      : { key: "file.named", values: { path } };
  if (exists === false) return [{ key: "file.missing", values: { file } }];
  const checks: Sentence[] = [];
  const least = String(sizeMin);
  const most = String(sizeMax);
  if (sizeMin !== undefined && sizeMax !== undefined) {
    checks.push({ key: "file.sizeBetween", values: { file, least, most } });
  } else if (sizeMin === 1) {
    checks.push({ key: "file.notEmpty", values: { file } });
  } else if (sizeMin !== undefined) {
    checks.push({ key: "file.sizeMin", values: { file, least } });
  } else if (sizeMax !== undefined) {
    checks.push({ key: "file.sizeMax", values: { file, most } });
  }
  if (contains !== undefined) {
    checks.push({ key: "file.contains", values: { file, text: contains } });
  }
  if (sha256 !== undefined) {
    checks.push({ key: "file.sha256", values: { file, hash: sha256 } });
  }
  return checks.length > 0
    ? checks
    : [{ key: "file.exists", values: { file } }];
}

function flowSentence(use: string, flow: FlowName | undefined): Sentence {
  if (!flow) return { key: "use", values: { flow: use } };
  const { name, count } = flow;
  return {
    key: count === 1 ? "useOne" : "useMany",
    values: { flow: name, number: String(count) },
  };
}

function dialogSentences(dialog: StepOf<"dialog">["dialog"]): Sentence[] {
  if (typeof dialog === "string") {
    return [{ key: `dialog.${dialog}`, values: {} }];
  }
  const { answer, text, message } = dialog;
  const answered: Sentence = text
    ? { key: "dialog.fill", values: { text } }
    : { key: `dialog.${answer}`, values: {} };
  if (message === undefined) return [answered];
  const checked: Sentence =
    typeof message === "object" && "contains" in message
      ? { key: "dialog.contains", values: { text: message.contains } }
      : {
          key: "dialog.equals",
          values: {
            text: typeof message === "string" ? message : message.equals,
          },
        };
  return [answered, checked];
}

function readSentence({
  from,
  saveAs,
  match,
}: StepOf<"read">["read"]): Sentence {
  const values = { target: targetSentence(from), name: saveAs };
  return match === undefined
    ? { key: "read.all", values }
    : { key: "read.part", values: { ...values, match } };
}

function mockSentence({ mock }: StepOf<"mock">): Sentence {
  return "preset" in mock
    ? { key: "mock.preset", values: { preset: mock.preset } }
    : { key: "mock.response", values: mock };
}

function expectMockSentence({ expectMock }: StepOf<"expectMock">): Sentence[] {
  const { route, response, matcher, body, query, times } = expectMock;
  const sent = Object.keys({ ...body, ...query }).join(", ");
  return [
    times === undefined
      ? { key: "expectMock.sent", values: { route } }
      : { key: "expectMock.times", values: { route, number: String(times) } },
    ...(response === undefined
      ? []
      : [{ key: "expectMock.response", values: { response } } as const]),
    ...(matcher === undefined
      ? []
      : [{ key: "expectMock.matcher", values: { matcher } } as const]),
    ...(sent === ""
      ? []
      : [{ key: "expectMock.fields", values: { fields: sent } } as const]),
  ];
}

export function sentencesOf(step: Step, flows?: FlowNames): Sentence[] {
  const one = (key: SentenceKey, values: Sentence["values"]) => [
    { key, values },
  ];
  if ("goto" in step) return one("goto", { url: step.goto });
  if ("click" in step) {
    return one("click", { target: targetSentence(step.click) });
  }
  if ("doubleClick" in step) {
    return one("doubleClick", { target: targetSentence(step.doubleClick) });
  }
  if ("hover" in step) {
    return one("hover", { target: targetSentence(step.hover) });
  }
  if ("type" in step) {
    const { text, into } = step.type;
    const target = targetSentence(into);
    return text === ""
      ? one("clear", { target })
      : one("type", { text, target });
  }
  if ("press" in step) {
    const { press } = step;
    if (typeof press === "string") return one("press", { key: press });
    return press.into
      ? one("pressIn", { key: press.key, target: targetSentence(press.into) })
      : one("press", { key: press.key });
  }
  if ("select" in step) {
    const { from, option } = step.select;
    const target = targetSentence(from);
    return one("select", { option: listed(option), target });
  }
  if ("upload" in step) {
    const { into, files } = step.upload;
    const target = targetSentence(into);
    return one("upload", { files: listed(files), target });
  }
  if ("wait" in step) {
    const { wait } = step;
    if (typeof wait === "string") return one("waitTime", { time: wait });
    const target = targetSentence(wait.for);
    return one(wait.state === "hidden" ? "waitHidden" : "waitVisible", {
      target,
    });
  }
  if ("expect" in step) return checkSentences(step.expect);
  if ("screenshot" in step) {
    const { screenshot } = step;
    const name = typeof screenshot === "string" ? screenshot : screenshot.name;
    return one("screenshot", { name });
  }
  if ("storage" in step) return [storageSentence(step.storage)];
  if ("use" in step) return [flowSentence(step.use, flows?.get(step.use))];
  if ("download" in step) return one("download", { name: step.download });
  if ("file" in step) return fileSentences(step.file);
  if ("dialog" in step) return dialogSentences(step.dialog);
  if ("read" in step) return [readSentence(step.read)];
  if ("mock" in step) return [mockSentence(step)];
  if ("expectMock" in step) return expectMockSentence(step);
  if ("tab" in step) {
    return step.tab === "close"
      ? one("tab.close", {})
      : one("tab.go", { number: String(step.tab) });
  }
  return one("shell", { command: step.shell.run });
}

function TextWithVariables({ text }: { text: string }) {
  const describe = useVariableText();
  let at = 0;
  return text.split(/(\$?\$\{[^}]*\})/).map((part) => {
    const key = at;
    at += part.length;
    const [name] = variablesIn(part);
    const known = name === undefined ? undefined : describe(name);
    return known ? (
      <Tooltip key={key} text={known.text}>
        {part}
      </Tooltip>
    ) : (
      part
    );
  });
}

function SentenceText({ sentence }: { sentence: Sentence }) {
  const { t } = useTranslation("steps");
  const template = t(sentence.key, { skipInterpolation: true }) as string;
  const parts = template.split(/\{\{(\w+)\}\}/);
  return parts.map((part, index): ReactNode => {
    if (index % 2 === 0) return part;
    const value = sentence.values[part];
    return typeof value === "string" ? (
      <b key={part} className="font-semibold">
        <TextWithVariables text={value} />
      </b>
    ) : (
      value && <SentenceText key={part} sentence={value} />
    );
  });
}

export function StepText({ step }: { step: Step }) {
  const flows = useFlowNames();
  return sentencesOf(step, flows).map((sentence, index) => (
    <span key={sentence.key}>
      {index > 0 && " · "}
      <SentenceText sentence={sentence} />
    </span>
  ));
}
