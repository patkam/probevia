import { readFileSync, realpathSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import {
  loadParameter,
  positionInStack,
  rememberSymlink,
} from "./call-site.js";
import {
  afterEach,
  beforeEach,
  type Collection,
  collectTests,
  defineTest,
  test,
} from "./define-test.js";
import { type FilePosition, ProbeviaError } from "./diagnostics.js";
import { nativeImport } from "./native-import.js";
import { TypeScriptFile } from "./typescript-source.js";

const apiModule = "@probevia/test";
const apiUrl = "probevia:test";
const apiKey = "probevia.test";
const typeScriptFile = /\.m?ts$/;

const api = { afterEach, beforeEach, defineTest, test };

let loads = 0;
let hooked = false;
let queue: Promise<unknown> = Promise.resolve();

function hookImports(): void {
  if (hooked) return;
  hooked = true;
  Reflect.set(globalThis, Symbol.for(apiKey), api);
  registerHooks({
    resolve(specifier, context, next) {
      const load = new URL(context.parentURL ?? "file:///").searchParams.get(
        loadParameter,
      );
      if (load === null) return next(specifier, context);
      if (specifier === apiModule) return { url: apiUrl, shortCircuit: true };
      const resolved = resolveTypeScript(specifier, (name) =>
        next(name, context),
      );
      const url = new URL(resolved.url);
      if (url.protocol === "file:" && typeScriptFile.test(url.pathname)) {
        url.searchParams.set(loadParameter, load);
      }
      return { ...resolved, url: url.href };
    },
    load(url, context, next) {
      if (url === apiUrl) {
        return {
          format: "module",
          shortCircuit: true,
          source: `export const { ${Object.keys(api).join(", ")} } = globalThis[Symbol.for("${apiKey}")];`,
        };
      }
      return url.includes(`?${loadParameter}=`)
        ? next(url, { ...context, format: "module-typescript" })
        : next(url, context);
    },
  });
}

function resolveTypeScript<Resolved>(
  specifier: string,
  resolve: (specifier: string) => Resolved,
): Resolved {
  try {
    return resolve(specifier);
  } catch (error) {
    if (!specifier.startsWith(".")) throw error;
    try {
      return resolve(`${specifier.replace(/\.js$/, "")}.ts`);
    } catch {
      throw error;
    }
  }
}

function positionInHeader(stack = ""): FilePosition | undefined {
  const lines = stack.split("\n");
  const [, url, line] = /^(file:\S+?):(\d+)$/.exec(lines[0] ?? "") ?? [];
  if (url === undefined) return undefined;
  const caret = lines.find((text) => /^\s*\^+\s*$/.test(text)) ?? "^";
  return positionInStack(`${url}:${line}:${caret.indexOf("^") + 1}`);
}

function syntaxProblem(file: string): ProbeviaError | undefined {
  try {
    new TypeScriptFile(file, readFileSync(file, "utf8"));
    return undefined;
  } catch (error) {
    return error instanceof ProbeviaError ? error : undefined;
  }
}

function toProblem(file: string, error: unknown): ProbeviaError {
  const { message, stack, code } = (
    error instanceof Error ? error : new Error(String(error))
  ) as NodeJS.ErrnoException;
  const position = positionInHeader(stack) ?? positionInStack(stack);
  const syntax =
    position || !(error instanceof SyntaxError)
      ? undefined
      : syntaxProblem(file);
  if (syntax) return syntax;
  const hint =
    code === "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX"
      ? " ใช้ได้เฉพาะ syntax ที่ลบ type แล้วเป็น JavaScript เช่น ใช้ object แทน enum"
      : "";
  return new ProbeviaError({
    file,
    ...position,
    message: `โหลดไฟล์ไม่ได้: ${message}${hint}`,
  });
}

async function importTests(file: string): Promise<Collection> {
  hookImports();
  loads += 1;
  rememberSymlink(file, realpathSync(file));
  const url = pathToFileURL(file);
  url.searchParams.set(loadParameter, String(loads));
  try {
    return await collectTests(() => nativeImport(url.href));
  } catch (error) {
    throw toProblem(file, error);
  }
}

export function loadTypeScriptTests(file: string): Promise<Collection> {
  const result = queue.then(() => importTests(file));
  queue = result.catch(() => {});
  return result;
}
