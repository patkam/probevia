import {
  type Document,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  type Node,
  type Pair,
  parseDocument,
} from "yaml";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import type { Path, Source } from "./source.js";

const unquotedVariable = /[{[,]\s*(?:[\p{L}\p{M}\p{N}_-]+:\s*)?\$\{/u;

export class YamlSource implements Source {
  readonly file: string;
  readonly value: unknown;
  readonly #document: Document.Parsed;
  readonly #lines = new LineCounter();

  constructor(file: string, text: string) {
    this.file = file;
    this.#document = parseDocument(text, {
      lineCounter: this.#lines,
      prettyErrors: false,
    });
    if (this.#document.errors.length > 0) {
      throw new ProbeviaError(
        this.#document.errors.slice(0, 1).map((error) => {
          const position = this.#position(error.pos[0]);
          const line = text.split(/\r?\n/)[position.line - 1] ?? "";
          const hint = unquotedVariable.test(line)
            ? ' ใส่เครื่องหมายคำพูดครอบ variable ที่อยู่ใน { } เช่น "${name}"'
            : "";
          return {
            file,
            ...position,
            message: `YAML ผิดรูปแบบ: ${error.message}${hint}`,
          };
        }),
      );
    }
    this.value = this.#document.toJS();
  }

  positionOf(path: Path): { line: number; column: number } {
    return this.#locate(path, false);
  }

  at(path: Path, message: string): Diagnostic {
    return { file: this.file, ...this.#locate(path, false), message };
  }

  atKey(path: Path, message: string): Diagnostic {
    return { file: this.file, ...this.#locate(path, true), message };
  }

  #position(offset: number) {
    const { line, col } = this.#lines.linePos(offset);
    return { line: Math.max(line, 1), column: Math.max(col, 1) };
  }

  #locate(path: Path, preferKey: boolean) {
    let node: unknown = this.#document.contents;
    let offset = startOf(node) ?? 0;
    for (const [index, segment] of path.entries()) {
      const pair = isMap(node)
        ? node.items.find((item) => keyOf(item) === String(segment))
        : undefined;
      const next = pair
        ? pair.value
        : isSeq(node)
          ? node.items[Number(segment)]
          : undefined;
      if (!pair && next === undefined) break;
      const isLast = index === path.length - 1;
      const keyStart = pair ? startOf(pair.key) : undefined;
      offset =
        (isLast && preferKey ? keyStart : startOf(next)) ?? keyStart ?? offset;
      node = next;
    }
    return this.#position(offset);
  }
}

function keyOf(pair: Pair): string {
  return isScalar(pair.key) ? String(pair.key.value) : String(pair.key);
}

function startOf(node: unknown): number | undefined {
  return (node as Node | null | undefined)?.range?.[0];
}
