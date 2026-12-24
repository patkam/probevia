import type { Step } from "@probevia/schema";

const placeholder = /\$?\$\{([^}]*)\}/g;

export function variablesIn(value: unknown): string[] {
  if (typeof value === "string") {
    return [...value.matchAll(placeholder)].flatMap(([matched, name = ""]) =>
      matched.startsWith("$$") ? [] : [name],
    );
  }
  if (value === null || typeof value !== "object") return [];
  return [...new Set(Object.values(value).flatMap(variablesIn))];
}

export const lastDownload = "lastDownload";
export const latestFile = `\${${lastDownload}}`;

export function savedBy(step: Step): string[] {
  if ("download" in step) return [lastDownload];
  if ("read" in step) return [step.read.saveAs];
  return "shell" in step && step.shell.saveAs !== undefined
    ? [step.shell.saveAs]
    : [];
}
