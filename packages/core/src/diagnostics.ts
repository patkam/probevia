import { isAbsolute, relative, sep } from "node:path";

export interface FilePosition {
  file: string;
  line: number;
  column: number;
}

export interface Diagnostic {
  message: string;
  file?: string;
  line?: number;
  column?: number;
  calledFrom?: FilePosition[];
}

export class ProbeviaError extends Error {
  readonly diagnostics: Diagnostic[];

  constructor(diagnostics: Diagnostic | Diagnostic[]) {
    const list = Array.isArray(diagnostics) ? diagnostics : [diagnostics];
    super(list.map((diagnostic) => formatDiagnostic(diagnostic)).join("\n"));
    this.name = "ProbeviaError";
    this.diagnostics = list;
  }
}

export function displayPath(file: string, cwd?: string): string {
  if (!cwd) return file;
  const path = relative(cwd, file);
  const outside = path.startsWith("..") || isAbsolute(path) || path === "";
  return outside ? file : path.split(sep).join("/");
}

export function formatPosition(
  { file, line, column }: FilePosition,
  cwd?: string,
): string {
  return `${displayPath(file, cwd)}:${line}:${column}`;
}

export function formatDiagnostic(diagnostic: Diagnostic, cwd?: string): string {
  const { file, line, column = 1, message, calledFrom = [] } = diagnostic;
  if (!file) return message;
  const place =
    line === undefined
      ? displayPath(file, cwd)
      : formatPosition({ file, line, column }, cwd);
  const callers = calledFrom.map((caller) => formatPosition(caller, cwd));
  const suffix = callers.length > 0 ? ` (เรียกจาก ${callers.join(", ")})` : "";
  return `${place} ${message}${suffix}`;
}

export function mergeCallers(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  const merged = new Map<string, Diagnostic>();
  for (const diagnostic of diagnostics) {
    const { file, line, column, message, calledFrom = [] } = diagnostic;
    const key = JSON.stringify([file, line, column, message]);
    const known = merged.get(key);
    if (!known) {
      merged.set(key, diagnostic);
      continue;
    }
    const callers = known.calledFrom ?? [];
    const added = calledFrom.filter(
      (caller) =>
        !callers.some(
          (other) => formatPosition(other) === formatPosition(caller),
        ),
    );
    if (added.length > 0) {
      merged.set(key, { ...known, calledFrom: [...callers, ...added] });
    }
  }
  return [...merged.values()];
}
