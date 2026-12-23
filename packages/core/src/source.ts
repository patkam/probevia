import type { Diagnostic } from "./diagnostics.js";

export type Path = readonly PropertyKey[];

export interface Source {
  readonly file: string;
  readonly value: unknown;
  positionOf(path: Path): { line: number; column: number };
  at(path: Path, message: string): Diagnostic;
  atKey(path: Path, message: string): Diagnostic;
}
