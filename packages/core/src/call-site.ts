import { sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Diagnostic, FilePosition } from "./diagnostics.js";
import type { Source } from "./source.js";

export const loadParameter = "probevia-load";

const userFrame = new RegExp(
  `(file:\\S+?\\?${loadParameter}=\\d+):(\\d+):(\\d+)`,
);

const shownFolders = new Map<string, string>();

export function rememberSymlink(file: string, realFile: string): void {
  const shown = file.split(sep);
  const real = realFile.split(sep);
  while (real.length > 0 && shown.length > 0 && shown.at(-1) === real.at(-1)) {
    shown.pop();
    real.pop();
  }
  if (real.length > 0) {
    shownFolders.set([...real, ""].join(sep), [...shown, ""].join(sep));
  }
}

function shownPath(file: string): string {
  const folder = [...shownFolders.keys()]
    .filter((real) => file.startsWith(real))
    .sort((a, b) => b.length - a.length)[0];
  return folder === undefined
    ? file
    : `${shownFolders.get(folder)}${file.slice(folder.length)}`;
}

export function positionInStack(
  stack: string | undefined,
): FilePosition | undefined {
  const [, url, line, column] = userFrame.exec(stack ?? "") ?? [];
  if (url === undefined) return undefined;
  return {
    file: shownPath(fileURLToPath(url)),
    line: Number(line),
    column: Number(column),
  };
}

export function callSite(): FilePosition | undefined {
  const { stackTraceLimit } = Error;
  Error.stackTraceLimit = 30;
  const { stack } = new Error();
  Error.stackTraceLimit = stackTraceLimit;
  return positionInStack(stack);
}

export class CallSource implements Source {
  readonly file: string;
  readonly value: unknown;
  readonly #position: FilePosition;

  constructor(position: FilePosition, value?: unknown) {
    this.file = position.file;
    this.value = value;
    this.#position = position;
  }

  positionOf() {
    const { line, column } = this.#position;
    return { line, column };
  }

  at(_path: unknown, message: string): Diagnostic {
    return { ...this.#position, message };
  }

  atKey(path: unknown, message: string): Diagnostic {
    return this.at(path, message);
  }
}
