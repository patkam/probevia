import type { Diagnostic } from "./diagnostics.js";
import { looksSecret, type SecretRegistry } from "./secrets.js";
import { didYouMean } from "./suggest.js";
import type { Path, YamlSource } from "./yaml-source.js";

const placeholder = /\$?\$\{([^}]*)\}/g;
const variableName = /^(env\.)?([A-Za-z_]\w*)$/;

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

export interface VariableScope {
  variables: Readonly<Record<string, string>>;
  env: EnvironmentVariables;
  runtimeNames?: ReadonlySet<string>;
  secrets: SecretRegistry;
}

export interface Interpolation<Value> {
  value: Value;
  diagnostics: Diagnostic[];
}

function interpolateText(
  text: string,
  scope: VariableScope,
  report: (message: string) => void,
): string {
  return text.replace(placeholder, (matched: string, inner: string) => {
    if (matched.startsWith("$$")) return matched.slice(1);
    const [, prefix, name] = variableName.exec(inner) ?? [];
    if (!name) {
      report(`variable "${matched}" เขียนไม่ถูกรูปแบบ`);
      return matched;
    }
    if (prefix) {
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
    if (Object.hasOwn(scope.variables, name)) {
      return scope.variables[name] as string;
    }
    if (!scope.runtimeNames?.has(name)) {
      report(
        `variable "${name}" ไม่มีค่า${didYouMean(name, Object.keys(scope.variables))}`,
      );
    }
    return matched;
  });
}

export function interpolate<Value>(
  value: Value,
  scope: VariableScope,
  source: YamlSource,
  path: Path,
): Interpolation<Value> {
  const diagnostics: Diagnostic[] = [];
  const visit = (current: unknown, currentPath: Path): unknown => {
    if (typeof current === "string") {
      return interpolateText(current, scope, (message) =>
        diagnostics.push(source.at(currentPath, message)),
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
  return { value: visit(value, path) as Value, diagnostics };
}

export function toText(
  values: Readonly<Record<string, string | number | boolean>> = {},
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, String(value)]),
  );
}
