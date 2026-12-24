import {
  type PoolReference,
  parsePoolReference,
  parseUniqueName,
  uniqueNames,
  uniquePrefix,
  variableNamePattern,
} from "@probevia/schema";
import type { Diagnostic } from "./diagnostics.js";
import { looksSecret, type SecretRegistry } from "./secrets.js";
import type { Path, Source } from "./source.js";
import { didYouMean } from "./suggest.js";

const placeholder = /\$?\$\{([^}]*)\}/g;
const environmentName = /^env\.([A-Za-z_]\w*)$/;

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

export type ReadPool = (
  reference: PoolReference,
  report: (message: string) => void,
) => string | undefined;

export interface VariableScope {
  variables: Readonly<Record<string, string>>;
  env: EnvironmentVariables;
  isRuntime?(name: string): boolean;
  explainMissing?(name: string): string;
  readPool?: ReadPool;
  secrets: SecretRegistry;
}

export interface Interpolation<Value> {
  value: Value;
  diagnostics: Diagnostic[];
  runtimeNames: string[];
}

function interpolateText(
  text: string,
  scope: VariableScope,
  report: (message: string) => void,
  foundRuntime: (name: string) => void,
): string {
  return text.replace(placeholder, (matched: string, inner: string) => {
    if (matched.startsWith("$$")) return matched.slice(1);
    const name = environmentName.exec(inner)?.[1];
    if (name) {
      const value = scope.env[name];
      if (value === undefined) {
        report(
          `ไม่พบค่าของ env.${name} ตั้งใน .env หรือ environment variable ของเครื่อง`,
        );
        return matched;
      }
      if (looksSecret(name)) scope.secrets.add(name, value);
      return value;
    }
    const reference = parsePoolReference(inner);
    if (reference) {
      if (!scope.readPool) {
        report(`ใช้ "${matched}" ได้เฉพาะใน step ของ test`);
        return matched;
      }
      const value = scope.readPool(reference, report);
      if (value === undefined) foundRuntime(inner);
      return value ?? matched;
    }
    if (inner.startsWith(uniquePrefix)) {
      if (!parseUniqueName(inner)) {
        const known = uniqueNames.map((unique) => `${uniquePrefix}${unique}`);
        report(
          `ไม่มีค่า "${inner}"${didYouMean(inner, known)} ที่มีคือ ${known.join(", ")}`,
        );
        return matched;
      }
      if (Object.hasOwn(scope.variables, inner)) {
        return scope.variables[inner] as string;
      }
      if (scope.isRuntime) foundRuntime(inner);
      else report(`ใช้ "${matched}" ได้เฉพาะใน step ของ test`);
      return matched;
    }
    if (!variableNamePattern.test(inner)) {
      report(`variable "${matched}" เขียนไม่ถูกรูปแบบ`);
      return matched;
    }
    if (scope.isRuntime?.(inner)) {
      foundRuntime(inner);
      return matched;
    }
    if (Object.hasOwn(scope.variables, inner)) {
      return scope.variables[inner] as string;
    }
    report(
      scope.explainMissing?.(inner) ??
        `variable "${inner}" ไม่มีค่า${didYouMean(inner, Object.keys(scope.variables))}`,
    );
    return matched;
  });
}

export function interpolate<Value>(
  value: Value,
  scope: VariableScope,
  source: Source,
  path: Path,
): Interpolation<Value> {
  const diagnostics: Diagnostic[] = [];
  const runtimeNames = new Set<string>();
  const visit = (current: unknown, currentPath: Path): unknown => {
    if (typeof current === "string") {
      return interpolateText(
        current,
        scope,
        (message) => diagnostics.push(source.at(currentPath, message)),
        (name) => runtimeNames.add(name),
      );
    }
    if (Array.isArray(current)) {
      return current.map((item, index) => visit(item, [...currentPath, index]));
    }
    if (current !== null && typeof current === "object") {
      return Object.fromEntries(
        Object.entries(current).map(([key, item]) => [
          key,
          visit(item, [...currentPath, key]),
        ]),
      );
    }
    return current;
  };
  const result = visit(value, path) as Value;
  return { value: result, diagnostics, runtimeNames: [...runtimeNames] };
}

export function placeholdersIn(text: string): string[] {
  return [...text.matchAll(placeholder)].flatMap(([matched, name = ""]) =>
    matched.startsWith("$$") ? [] : [name],
  );
}

export function toText(
  values: Readonly<Record<string, string | number | boolean>> = {},
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, String(value)]),
  );
}
