import { basename, join, resolve } from "node:path";
import type { ProjectConfig } from "@probevia/schema";
import { poolNameSchema } from "@probevia/schema";
import { defaultSettings } from "./config.js";
import { decodeCsv } from "./csv-file.js";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import {
  addToSeed,
  isSecretColumn,
  loadPools,
  missingPool,
  type PoolLibrary,
  parseSeed,
  poolFile,
  type SeedImport,
  withoutEnvironment,
} from "./pool-files.js";
import { type PoolCounts, type PoolRowState, PoolStore } from "./pool-store.js";
import { readBytes } from "./replace-file.js";
import { openPoolDatabase } from "./run-pools.js";
import { didYouMean } from "./suggest.js";

export const defaultWarnAt = 5;

export interface PoolProject {
  root: string;
  config: ProjectConfig;
  environment?: string | undefined;
}

export interface PoolSummary extends PoolCounts {
  name: string;
  file: string;
  columns: { name: string; secret: boolean }[];
  warnAt: number;
  problems: Diagnostic[];
}

export interface PoolRowView extends Omit<PoolRowState, "updatedAt"> {
  number: number;
  values: Record<string, string | null>;
  updatedAt: string;
}

export interface PoolImport extends SeedImport {
  file: string;
}

export function poolEnvironments({ environments = {} }: ProjectConfig) {
  const names = Object.keys(environments);
  return names.length > 0 ? names : [withoutEnvironment];
}

function environmentOf({ config, environment }: PoolProject): string {
  const names = poolEnvironments(config);
  const listed = names.join(", ");
  if (environment !== undefined) {
    if (names.includes(environment)) return environment;
    throw new ProbeviaError({
      message: `ไม่มี environment "${environment}"${didYouMean(environment, names)} ที่มีคือ ${listed}`,
    });
  }
  const [first = withoutEnvironment, ...others] = names;
  if (config.defaultEnv !== undefined) return config.defaultEnv;
  if (others.length === 0) return first;
  throw new ProbeviaError({
    message: `มีหลาย environment ให้เลือกด้วย --env หรือใส่ defaultEnv ที่มีคือ ${listed}`,
  });
}

function resultsDirOf(
  { root, config }: PoolProject,
  environment: string,
): string {
  const { resultsDir } = {
    ...defaultSettings,
    ...config.settings,
    ...config.environments?.[environment]?.settings,
  };
  return resolve(root, resultsDir);
}

interface OpenedPools {
  environment: string;
  library: PoolLibrary;
  store: PoolStore;
  runIdOf(name: string): string;
}

async function withPools<Value>(
  project: PoolProject,
  action: (opened: OpenedPools) => Value,
): Promise<Value> {
  const environment = environmentOf(project);
  const library = loadPools(project.root, environment);
  const database = await openPoolDatabase(resultsDirOf(project, environment));
  try {
    const store = new PoolStore(database, environment);
    const seeds = [...library.values()].flatMap(({ seed }) => seed ?? []);
    store.sync(seeds, project.config.pools ?? {});
    store.releaseDeadRuns();
    return action({
      environment,
      library,
      store,
      runIdOf: (name) => {
        const run = database
          .prepare("SELECT id FROM runs WHERE folder = ?")
          .get(basename(name));
        return run ? String(run.id) : name;
      },
    });
  } finally {
    database.close();
  }
}

function seedOf({ library }: OpenedPools, name: string) {
  const entry = library.get(name);
  if (!entry) throw new ProbeviaError({ message: missingPool(library, name) });
  if (!entry.seed) throw new ProbeviaError(entry.diagnostics);
  return entry.seed;
}

export function listPools(project: PoolProject): Promise<PoolSummary[]> {
  const settings = project.config.pools ?? {};
  return withPools(project, ({ environment, library, store }) =>
    [...library].map(([name, { seed, diagnostics }]) => ({
      name,
      file: poolFile(project.root, environment, name),
      columns: (seed?.columns ?? []).map((column) => ({
        name: column,
        secret: isSecretColumn(settings, name, column),
      })),
      ...store.counts(name),
      warnAt: settings[name]?.warnAt ?? defaultWarnAt,
      problems: diagnostics,
    })),
  );
}

export function readPoolRows(
  project: PoolProject,
  name: string,
): Promise<PoolRowView[]> {
  const settings = project.config.pools ?? {};
  return withPools(project, (opened) => {
    const { rows } = seedOf(opened, name);
    const states = opened.store.rows(name);
    return rows.map(({ key, number, values }) => ({
      ...(states.get(key) as PoolRowState),
      number,
      values: Object.fromEntries(
        Object.entries(values).map(([column, value]) => [
          column,
          isSecretColumn(settings, name, column) ? null : value,
        ]),
      ),
    }));
  });
}

export async function importPool(
  project: PoolProject,
  name: string,
  source: { file: string } | { text: string },
): Promise<PoolImport> {
  const checked = poolNameSchema.safeParse(name);
  if (!checked.success) {
    const [issue] = checked.error.issues;
    throw new ProbeviaError({
      message: `ชื่อ pool "${name}" ใช้ไม่ได้ ${issue?.message}`,
    });
  }
  const file = poolFile(project.root, environmentOf(project), name);
  const given =
    "file" in source
      ? parseSeed(name, source.file, await readImport(source.file))
      : parseSeed(
          name,
          join(project.root, `${name}.csv`),
          source.text,
          loadPools(project.root, environmentOf(project)).get(name)?.seed
            ?.columns,
        );
  return { file, ...(await addToSeed(file, given)) };
}

async function readImport(file: string): Promise<string> {
  try {
    return decodeCsv(await readBytes(file)).text;
  } catch {
    throw new ProbeviaError({ file, message: "อ่านไฟล์นี้ไม่ได้" });
  }
}

export function releasePoolRows(
  project: PoolProject,
  name: string,
  keys: readonly string[],
): Promise<number> {
  return withPools(project, (opened) => {
    seedOf(opened, name);
    return opened.store.release(name, keys);
  });
}

export function releasePoolRun(
  project: PoolProject,
  name: string,
  run: string,
): Promise<number> {
  return withPools(project, (opened) => {
    seedOf(opened, name);
    const runId = opened.runIdOf(run);
    if (opened.store.isLive(runId)) {
      throw new ProbeviaError({
        message: "run นี้ยังทำงานอยู่ หยุดก่อนแล้วค่อยคืนแถว",
      });
    }
    return opened.store.releaseRun(name, runId);
  });
}
