import { tsPlugin } from "@sveltejs/acorn-typescript";
import { Parser } from "acorn";
import {
  type Diagnostic,
  type FilePosition,
  ProbeviaError,
} from "./diagnostics.js";
import type { Path, Source } from "./source.js";

interface SyntaxNode {
  type: string;
  loc: { start: { line: number; column: number } };
  [field: string]: unknown;
}

const wrappers = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "ParenthesizedExpression",
]);

const parser = Parser.extend(tsPlugin());

function isNode(value: unknown): value is SyntaxNode {
  return value !== null && typeof value === "object" && "type" in value;
}

function* nodesIn(value: unknown): Generator<SyntaxNode> {
  if (Array.isArray(value)) {
    for (const item of value) yield* nodesIn(item);
  } else if (isNode(value)) {
    yield value;
    yield* nodesIn(Object.values(value));
  }
}

function positionOfNode({ loc }: SyntaxNode) {
  return { line: loc.start.line, column: loc.start.column + 1 };
}

function unwrap(node: unknown): SyntaxNode | undefined {
  if (!isNode(node)) return undefined;
  return wrappers.has(node.type) ? unwrap(node.expression) : node;
}

function textOf(node: unknown): string | undefined {
  const inner = unwrap(node);
  if (inner?.type === "Identifier") return String(inner.name);
  return inner?.type === "Literal" ? String(inner.value) : undefined;
}

function findProperty(node: SyntaxNode, name: PropertyKey) {
  const properties = node.properties as SyntaxNode[];
  return properties.find(
    ({ type, computed, key }) =>
      type === "Property" && computed !== true && textOf(key) === String(name),
  );
}

function findElement(node: SyntaxNode, index: number) {
  const elements = node.elements as (SyntaxNode | null)[];
  const before = elements.slice(0, index + 1);
  if (before.some((element) => element?.type === "SpreadElement")) {
    return undefined;
  }
  return elements[index] ?? undefined;
}

export interface TestOutline {
  name: string | undefined;
  tags: string[];
}

function stringsIn(node: unknown): string[] {
  const list = unwrap(node);
  if (list?.type !== "ArrayExpression") return [];
  return (list.elements as unknown[]).flatMap((element) => {
    const item = unwrap(element);
    return item?.type === "Literal" ? [String(item.value)] : [];
  });
}

const testFunctions = new Set(["test", "defineTest"]);

export class TypeScriptFile {
  readonly #file: string;
  readonly #nodes: SyntaxNode[];

  constructor(file: string, text: string) {
    this.#file = file;
    try {
      const program = parser.parse(text, {
        ecmaVersion: "latest",
        sourceType: "module",
        locations: true,
      });
      this.#nodes = [...nodesIn(program)];
    } catch (error) {
      const { message, loc } = error as SyntaxError & {
        loc?: { line: number; column: number };
      };
      throw new ProbeviaError({
        file,
        line: loc?.line ?? 1,
        column: (loc?.column ?? 0) + 1,
        message: `TypeScript ผิดรูปแบบ: ${message.replace(/ \(\d+:\d+\)$/, "")}`,
      });
    }
  }

  sourceOf(value: unknown, call: FilePosition): Source {
    const node = this.#nodes.find((candidate) => {
      if (candidate.type !== "CallExpression") return false;
      const { line, column } = positionOfNode(candidate);
      return line === call.line && column === call.column;
    });
    const args = (node?.arguments ?? []) as SyntaxNode[];
    return new CallArgumentsSource(call, value, args);
  }

  usesOfFlows(): { flow: string; position: FilePosition }[] {
    return this.#nodes.flatMap((node) => {
      const flow = this.#usedFlow(node);
      return flow === undefined
        ? []
        : [{ flow, position: { file: this.#file, ...positionOfNode(node) } }];
    });
  }

  outline(): TestOutline[] {
    return this.#nodes.flatMap((node) => {
      if (node.type !== "CallExpression") return [];
      const callee = unwrap(node.callee);
      if (callee?.type !== "Identifier") return [];
      if (!testFunctions.has(String(callee.name))) return [];
      const args = (node.arguments as SyntaxNode[]).map(unwrap);
      const options = args.find((arg) => arg?.type === "ObjectExpression");
      const field = (name: string) =>
        options ? unwrap(findProperty(options, name)?.value) : undefined;
      const title = args[0] === options ? field("name") : args[0];
      return [
        {
          name: title?.type === "Literal" ? textOf(title) : undefined,
          tags: stringsIn(field("tags")),
        },
      ];
    });
  }

  usesStep(name: string): boolean {
    return this.#nodes.some((node) => {
      if (node.type === "ObjectExpression") {
        return findProperty(node, name) !== undefined;
      }
      return node.type === "MemberExpression" && textOf(node.property) === name;
    });
  }

  #usedFlow(node: SyntaxNode): string | undefined {
    if (node.type === "ObjectExpression") {
      const value = unwrap(findProperty(node, "use")?.value);
      return value?.type === "Literal" ? textOf(value) : undefined;
    }
    const callee = node.type === "CallExpression" ? node.callee : undefined;
    if (!isNode(callee) || callee.type !== "MemberExpression") return undefined;
    const [flow] = node.arguments as SyntaxNode[];
    return textOf(callee.property) === "use" && flow?.type === "Literal"
      ? textOf(flow)
      : undefined;
  }
}

class CallArgumentsSource implements Source {
  readonly file: string;
  readonly value: unknown;
  readonly #call: FilePosition;
  readonly #name: SyntaxNode | undefined;
  readonly #fields: SyntaxNode | undefined;

  constructor(call: FilePosition, value: unknown, args: SyntaxNode[]) {
    this.file = call.file;
    this.value = value;
    this.#call = call;
    const objects = args.filter(
      (arg) => unwrap(arg)?.type === "ObjectExpression",
    );
    this.#fields = objects[0];
    this.#name = args[0] === objects[0] ? undefined : args[0];
  }

  positionOf(path: Path) {
    return this.#locate(path, false);
  }

  at(path: Path, message: string): Diagnostic {
    return { file: this.file, ...this.#locate(path, false), message };
  }

  atKey(path: Path, message: string): Diagnostic {
    return { file: this.file, ...this.#locate(path, true), message };
  }

  #locate(path: Path, preferKey: boolean) {
    if (path[0] === "name" && this.#name) return positionOfNode(this.#name);
    let position = { line: this.#call.line, column: this.#call.column };
    let node = unwrap(this.#fields);
    for (const [index, segment] of path.entries()) {
      const isLast = index === path.length - 1;
      if (node?.type === "ObjectExpression") {
        const property = findProperty(node, segment);
        if (!property) break;
        const { key, value } = property as SyntaxNode & {
          key: SyntaxNode;
          value: SyntaxNode;
        };
        position = positionOfNode(isLast && preferKey ? key : value);
        node = unwrap(value);
      } else if (node?.type === "ArrayExpression") {
        const element = findElement(node, Number(segment));
        if (!element) break;
        position = positionOfNode(element);
        node = unwrap(element);
      } else break;
    }
    return position;
  }
}
