import {
  type SimpleLocator,
  type StepReport,
  stepSchema,
} from "@probevia/schema";
import en from "../../i18n/en/results.json";
import th from "../../i18n/th/results.json";

interface Mismatch {
  way: "contains" | "equals";
  text: string;
}

const parsed = ({ step }: StepReport) => stepSchema.safeParse(step).data;

export function mismatchOf(report: StepReport): Mismatch | undefined {
  const step = parsed(report);
  const { problem } = report;
  if (problem?.kind !== "text" || problem.expected === undefined) {
    return undefined;
  }
  if (!step || !("expect" in step) || !("text" in step.expect)) {
    return undefined;
  }
  const { text } = step.expect;
  const isPart = typeof text === "object" && "contains" in text;
  return { way: isPart ? "contains" : "equals", text: problem.expected };
}

const searchWords = [en.searchWord, th.searchWord];

const isSearchField = (locator: SimpleLocator) =>
  Object.values(locator).some((value) =>
    searchWords.some((word) => String(value).toLowerCase().includes(word)),
  );

export function searchedText(before: readonly StepReport[]) {
  const steps = before.map(parsed);
  const opened = steps.findLastIndex((step) => step && "goto" in step);
  for (const step of steps.slice(opened + 1).reverse()) {
    if (step && "type" in step && isSearchField(step.type.into)) {
      return step.type.text || undefined;
    }
  }
  return undefined;
}
