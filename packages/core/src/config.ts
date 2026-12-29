import { access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  type Browser,
  configSchema,
  environmentSchema,
  interceptPattern,
  type MockviaSettings,
  mockviaSchema,
  mockviaTokenPattern,
  type PoolSettings,
  type ProjectConfig,
  poolSettingsSchema,
  type Settings,
  settingsSchema,
} from "@probevia/schema";
import { defaultAllowlist } from "./allowlist.js";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import { loadEnvironmentVariables } from "./env-files.js";
import { defaultMockviaUrl } from "./mockvia-client.js";
import { readText } from "./replace-file.js";
import { looksSecret, SecretRegistry } from "./secrets.js";
import type { Path } from "./source.js";
import { didYouMean } from "./suggest.js";
import { toDiagnostics } from "./validate.js";
import {
  type EnvironmentVariables,
  interpolate,
  toText,
  type VariableScope,
} from "./variables.js";
import { YamlSource } from "./yaml-source.js";

const sendableToken = /^[!-~]+$/;

export const configFileName = "probevia.config.yaml";

export interface ResolvedSettings {
  browser: NonNullable<Settings["browser"]>;
  timeout: string;
  retries: number;
  capture: Required<NonNullable<Settings["capture"]>>;
  network: boolean;
  storage: boolean;
  keepSession: false | string[];
  resultsDir: string;
  keepRuns: number;
}

export interface ResolvedMockvia {
  url: string;
  token?: string;
  tokenName?: string;
  intercept: string[];
  strict: boolean;
  resetState: boolean;
}

export interface ResolvedConfig {
  root: string;
  file?: string;
  name?: string;
  envName?: string;
  targets: Record<string, { baseUrl: string }>;
  variables: Record<string, string>;
  settings: ResolvedSettings;
  mcpEnabled: boolean;
  allowlist: string[];
  pools: Record<string, PoolSettings>;
  mockvia?: ResolvedMockvia;
}

export interface ProjectContext {
  config: ResolvedConfig;
  env: EnvironmentVariables;
  secrets: SecretRegistry;
  warnings: Diagnostic[];
}

export interface ProjectOptions {
  cwd: string;
  path?: string;
  configPath?: string;
  envName?: string;
  overrides?: Settings;
  defaultBrowser?: Browser;
  processEnv?: EnvironmentVariables;
  secrets?: SecretRegistry;
  mockviaTokens?: MockviaTokens;
}

export type MockviaTokens = (url: string) => string | undefined;

export const defaultSettings: ResolvedSettings = {
  browser: "chromium",
  timeout: "10s",
  retries: 0,
  capture: {
    screenshots: "on-failure",
    video: "on-failure",
    resolution: "1280x720",
    frameRate: 25,
    fullPage: false,
  },
  network: true,
  storage: true,
  keepSession: [],
  resultsDir: "probevia-results",
  keepRuns: 50,
};

const knownKeys = [
  ...Object.keys(configSchema.shape),
  ...Object.keys(environmentSchema.shape),
  ...Object.keys(settingsSchema.shape),
  "baseUrl",
  "screenshots",
  "video",
  "resolution",
  "frameRate",
  "fullPage",
  ...Object.keys(poolSettingsSchema.shape),
  "enabled",
  "allowlist",
  "allowAddTargets",
  ...Object.keys(mockviaSchema.shape),
];

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => true,
    () => false,
  );
}

export async function findConfig(from: string): Promise<string | undefined> {
  const candidate = join(from, configFileName);
  if (await exists(candidate)) return candidate;
  const parent = dirname(from);
  return parent === from ? undefined : findConfig(parent);
}

function withoutUndefined<Value extends object>(value: Value): Value {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Value;
}

function mergeSettings(...layers: (Settings | undefined)[]): ResolvedSettings {
  const merged = structuredClone(defaultSettings);
  for (const { capture = {}, ...rest } of layers.map((layer) => layer ?? {})) {
    Object.assign(merged, withoutUndefined(rest));
    Object.assign(merged.capture, withoutUndefined(capture));
  }
  return merged;
}

function chooseEnvironment(
  source: YamlSource,
  config: ProjectConfig,
  requested: string | undefined,
): string | undefined {
  const names = Object.keys(config.environments ?? {});
  const listed = names.length > 0 ? names.join(", ") : "ยังไม่มี";
  if (requested !== undefined && !names.includes(requested)) {
    throw new ProbeviaError({
      file: source.file,
      message: `ไม่มี environment "${requested}"${didYouMean(requested, names)} ที่มีคือ ${listed}`,
    });
  }
  const { defaultEnv } = config;
  if (defaultEnv !== undefined && !names.includes(defaultEnv)) {
    throw new ProbeviaError(
      source.at(
        ["defaultEnv"],
        `ไม่มี environment "${defaultEnv}"${didYouMean(defaultEnv, names)} ที่มีคือ ${listed}`,
      ),
    );
  }
  const chosen = requested ?? defaultEnv;
  if (chosen === undefined && names.length > 1) {
    throw new ProbeviaError(
      source.atKey(
        ["environments"],
        `มีหลาย environment ให้เลือกด้วย --env หรือใส่ defaultEnv ที่มีคือ ${listed}`,
      ),
    );
  }
  return chosen ?? names[0];
}

function checkTargetNames(
  source: YamlSource,
  config: ProjectConfig,
): Diagnostic[] {
  const { targets, environments = {} } = config;
  if (!targets) return [];
  const known = Object.keys(targets);
  return Object.entries(environments).flatMap(([envName, environment]) =>
    Object.keys(environment.targets ?? {})
      .filter((name) => !known.includes(name))
      .map((name) =>
        source.atKey(
          ["environments", envName, "targets", name],
          `ไม่มีเว็บเป้าหมาย "${name}" ใน targets${didYouMean(name, known)}`,
        ),
      ),
  );
}

function secretWarnings(source: YamlSource): Diagnostic[] {
  const warnings: Diagnostic[] = [];
  const visit = (value: unknown, path: PropertyKey[]) => {
    if (value !== null && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        visit(item, [...path, Array.isArray(value) ? Number(key) : key]);
      }
      return;
    }
    const name = String(path.at(-1));
    if (looksSecret(name) && !String(value).includes("${env.")) {
      warnings.push(
        source.atKey(
          path,
          `"${name}" ดูเป็นค่าลับ ให้ย้ายไป .env แล้วเรียกด้วย "\${env.NAME}"`,
        ),
      );
    }
  };
  visit(source.value, []);
  return warnings;
}

export function parseConfig(file: string, text: string) {
  const source = new YamlSource(file, text);
  const result = configSchema.safeParse(source.value);
  if (!result.success) {
    throw new ProbeviaError(
      toDiagnostics(source, result.error.issues, source.value, [], knownKeys),
    );
  }
  const diagnostics = checkTargetNames(source, result.data);
  if (diagnostics.length > 0) throw new ProbeviaError(diagnostics);
  return { source, config: result.data };
}

function resolveToken(
  name: string | undefined,
  url: string,
  { env, secrets }: VariableScope,
  tokens: MockviaTokens | undefined,
): Pick<ResolvedMockvia, "token" | "tokenName"> & { problem?: string } {
  const written = name === undefined ? undefined : env[name]?.trim();
  const token = written || tokens?.(url);
  const named = name === undefined ? {} : { tokenName: name };
  if (!token) return named;
  secrets.add("token", token);
  return sendableToken.test(token)
    ? { ...named, token }
    : {
        problem:
          "token ของ Mockvia ใช้ไม่ได้ ต้องเป็นตัวอักษรอังกฤษ ตัวเลข และเครื่องหมาย ไม่มีเว้นวรรค ให้คัดลอกมาใหม่",
      };
}

function resolveMockvia(
  source: YamlSource,
  config: ProjectConfig,
  chosen: string | undefined,
  scope: VariableScope,
  tokens: MockviaTokens | undefined,
): { mockvia?: ResolvedMockvia; diagnostics: Diagnostic[] } {
  const layers: [Path, MockviaSettings | undefined][] = [
    [["mockvia"], config.mockvia],
    [
      ["environments", chosen ?? "", "mockvia"],
      chosen === undefined ? undefined : config.environments?.[chosen]?.mockvia,
    ],
  ];
  const diagnostics: Diagnostic[] = [];
  let merged: MockviaSettings | undefined;
  let tokenAt: { name: string | undefined; path: Path } | undefined;
  for (const [path, layer] of layers) {
    if (!layer) continue;
    const { token: text, ...settings } = layer;
    if (text !== undefined) {
      tokenAt = {
        name: mockviaTokenPattern.exec(text)?.[1],
        path: [...path, "token"],
      };
    }
    const resolved = interpolate(settings, scope, source, path);
    diagnostics.push(...resolved.diagnostics);
    const { url, intercept = [] } = resolved.value;
    if (url !== undefined && !/^https?:\/\/./i.test(url)) {
      diagnostics.push(
        source.at(
          [...path, "url"],
          `mockvia.url ต้องเป็น URL เต็ม เช่น ${defaultMockviaUrl}`,
        ),
      );
    }
    for (const [index, pattern] of intercept.entries()) {
      if (interceptPattern.test(pattern)) continue;
      diagnostics.push(
        source.at(
          [...path, "intercept", index],
          "mockvia.intercept ต้องขึ้นต้นด้วย http://, https:// หรือ ** เช่น https://api.example.com/** หรือ **/login",
        ),
      );
    }
    merged = { ...merged, ...withoutUndefined(resolved.value) };
  }
  if (!merged || merged.enabled === false) return { diagnostics };
  const {
    url = defaultMockviaUrl,
    intercept = [],
    strict = false,
    resetState = true,
  } = merged;
  const { problem, ...token } = resolveToken(tokenAt?.name, url, scope, tokens);
  if (problem !== undefined) {
    diagnostics.push(source.at(tokenAt?.path ?? ["mockvia"], problem));
  }
  return {
    mockvia: { url, ...token, intercept, strict, resetState },
    diagnostics,
  };
}

export async function loadProject(
  options: ProjectOptions,
): Promise<ProjectContext> {
  const {
    cwd,
    path,
    configPath,
    envName,
    overrides,
    defaultBrowser,
    processEnv = {},
  } = options;
  const fallback = { browser: defaultBrowser };
  const { secrets = new SecretRegistry() } = options;
  const file = configPath
    ? resolve(cwd, configPath)
    : ((await findConfig(resolve(cwd, path ?? "."))) ??
      (await findConfig(cwd)));
  if (!file) {
    if (envName !== undefined) {
      throw new ProbeviaError({
        message: `เลือก environment "${envName}" ไม่ได้ เพราะไม่พบ ${configFileName}`,
      });
    }
    const settings = mergeSettings(fallback, overrides);
    return {
      config: {
        root: cwd,
        targets: {},
        variables: {},
        settings: {
          ...settings,
          resultsDir: resolve(cwd, settings.resultsDir),
        },
        mcpEnabled: true,
        allowlist: [],
        pools: {},
      },
      env: await loadEnvironmentVariables(cwd, undefined, processEnv, secrets),
      secrets,
      warnings: [{ message: `ไม่พบ ${configFileName} ใช้ค่าเริ่มต้นแทน` }],
    };
  }
  if (!(await exists(file))) {
    throw new ProbeviaError({ message: `ไม่พบไฟล์ config ${file}` });
  }
  const { source, config } = parseConfig(file, await readText(file));
  const root = dirname(file);
  const chosen = chooseEnvironment(source, config, envName);
  const environment = chosen ? config.environments?.[chosen] : undefined;
  const env = await loadEnvironmentVariables(root, chosen, processEnv, secrets);
  const scope = { variables: {}, env, secrets };
  const base = interpolate(
    Object.fromEntries(
      Object.entries(config.targets ?? {}).filter(
        ([name]) => !environment?.targets?.[name],
      ),
    ),
    scope,
    source,
    ["targets"],
  );
  const overridden = interpolate(environment?.targets ?? {}, scope, source, [
    "environments",
    chosen ?? "",
    "targets",
  ]);
  const variables = interpolate(toText(environment?.variables), scope, source, [
    "environments",
    chosen ?? "",
    "variables",
  ]);
  const { mockvia, diagnostics: mockviaProblems } = resolveMockvia(
    source,
    config,
    chosen,
    scope,
    options.mockviaTokens,
  );
  const diagnostics = [
    ...[base, overridden, variables].flatMap((result) => result.diagnostics),
    ...mockviaProblems,
  ];
  if (diagnostics.length > 0) throw new ProbeviaError(diagnostics);
  const settings = mergeSettings(
    fallback,
    config.settings,
    environment?.settings,
    overrides,
  );
  const targets = { ...base.value, ...overridden.value };
  return {
    config: {
      root,
      file,
      name: config.name,
      ...(chosen ? { envName: chosen } : {}),
      targets,
      variables: variables.value,
      settings: { ...settings, resultsDir: resolve(root, settings.resultsDir) },
      mcpEnabled: config.mcp?.enabled ?? true,
      allowlist: config.mcp?.allowlist ?? defaultAllowlist(targets),
      pools: config.pools ?? {},
      ...(mockvia ? { mockvia } : {}),
    },
    env,
    secrets,
    warnings: secretWarnings(source),
  };
}
