import { isAbsolute, relative, sep } from "node:path";

export interface Diagnostic {
  message: string;
  file?: string;
  line?: number;
  column?: number;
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

export function formatDiagnostic(diagnostic: Diagnostic, cwd?: string): string {
  const { file, line, column, message } = diagnostic;
  if (!file) return message;
  const position = line === undefined ? "" : `:${line}:${column ?? 1}`;
  return `${displayPath(file, cwd)}${position} ${message}`;
}
