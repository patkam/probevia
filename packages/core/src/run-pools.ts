import { mkdir } from "node:fs/promises";
import type { DatabaseSync } from "node:sqlite";
import type { PoolReference, PoolUse } from "@probevia/schema";
import type { ProjectContext } from "./config.js";
import { displayPath, ProbeviaError } from "./diagnostics.js";
import { openHistory } from "./history-database.js";
import { importRuns } from "./import-runs.js";
import {
  isSecretColumn,
  type PoolLibrary,
  type PoolRow,
  type PoolSeed,
  poolFile,
  poolProblem,
  readSeed,
  shownValues,
  withoutEnvironment,
} from "./pool-files.js";
import { PoolStore, type PoolUser } from "./pool-store.js";

const sayAliveEveryMs = 15_000;

export interface PoolShortage {
  pool: string;
  environment: string;
  needed: number;
  available: number;
}

export class PoolShortageError extends ProbeviaError {
  readonly shortages: PoolShortage[];

  constructor(shortages: PoolShortage[], root: string) {
    super(
      shortages.map(({ pool, environment, needed, available }) => ({
        file: poolFile(root, environment, pool),
        message: `pool "${pool}" ใน environment "${environment}" มีแถวว่างไม่พอ ต้องใช้ ${needed} แถว เหลือ ${available} แถว ขาดอีก ${needed - available} แถว`,
      })),
    );
    this.name = "PoolShortageError";
    this.shortages = shortages;
  }
}

interface PoolTest {
  file: string;
  name: string;
  pools: readonly string[];
}

interface HeldRow {
  row: PoolRow;
  used: boolean;
}

export async function openPoolDatabase(
  resultsDir: string,
): Promise<DatabaseSync> {
  const database = await openHistory(resultsDir);
  try {
    await importRuns(database, resultsDir);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

export class RunPools {
  readonly project: ProjectContext;
  readonly library: PoolLibrary;
  readonly environment: string;
  readonly #rows = new Map<string, Map<string, PoolRow>>();
  #database: DatabaseSync | undefined;
  #store: PoolStore | undefined;
  #runId = "";
  #timer: NodeJS.Timeout | undefined;

  private constructor(project: ProjectContext, library: PoolLibrary) {
    this.project = project;
    this.library = library;
    this.environment = project.config.envName ?? withoutEnvironment;
  }

  static async open(
    project: ProjectContext,
    library: PoolLibrary,
    tests: readonly PoolTest[],
  ): Promise<RunPools> {
    const pools = new RunPools(project, library);
    if (library.size === 0) return pools;
    const { settings, pools: poolSettings } = project.config;
    await mkdir(settings.resultsDir, { recursive: true });
    pools.#database = await openPoolDatabase(settings.resultsDir);
    try {
      pools.#store = new PoolStore(pools.#database, pools.environment);
      const seeds = [...library.values()].flatMap(({ seed }) => seed ?? []);
      for (const seed of seeds) pools.#remember(seed);
      pools.#store.sync(seeds, poolSettings);
      pools.#store.releaseDeadRuns();
      pools.#checkEnough(tests);
      return pools;
    } catch (error) {
      pools.close();
      throw error;
    }
  }

  get store(): PoolStore {
    return this.#store as PoolStore;
  }

  get runId(): string {
    return this.#runId;
  }

  begin(runId: string): void {
    if (!this.#store) return;
    this.#runId = runId;
    this.#store.beginRun(runId);
    this.#timer = setInterval(() => {
      try {
        this.#store?.keepAlive(runId);
      } catch {
        return;
      }
    }, sayAliveEveryMs);
    this.#timer.unref();
  }

  close(): void {
    clearInterval(this.#timer);
    try {
      if (this.#runId !== "") this.#store?.endRun(this.#runId);
    } finally {
      this.#database?.close();
      this.#database = undefined;
      this.#store = undefined;
    }
  }

  shortageOf(pools: readonly string[]): PoolShortageError {
    return new PoolShortageError(
      pools.map((pool) => ({
        pool,
        environment: this.environment,
        needed: 1,
        available: 0,
      })),
      this.project.config.root,
    );
  }

  rowOf(pool: string, key: string): PoolRow {
    const known = this.#rows.get(pool)?.get(key);
    if (known) return known;
    const { root } = this.project.config;
    try {
      this.#remember(readSeed(pool, poolFile(root, this.environment, pool)));
    } catch {
      this.#rows.delete(pool);
    }
    const row = this.#rows.get(pool)?.get(key);
    if (row) return row;
    throw new Error(`ไฟล์ของ pool "${pool}" ถูกแก้ระหว่าง run ให้ run ใหม่`);
  }

  #remember({ name, rows }: PoolSeed): void {
    this.#rows.set(name, new Map(rows.map((row) => [row.key, row])));
  }

  #checkEnough(tests: readonly PoolTest[]): void {
    const needed = new Map<string, number>();
    for (const pool of tests.flatMap((test) => test.pools)) {
      needed.set(pool, (needed.get(pool) ?? 0) + 1);
    }
    const shortages = [...needed].flatMap(([pool, count]) => {
      const { available } = this.store.counts(pool);
      return available < count
        ? [
            {
              pool,
              environment: this.environment,
              needed: count,
              available,
            },
          ]
        : [];
    });
    if (shortages.length > 0) {
      throw new PoolShortageError(shortages, this.project.config.root);
    }
  }
}

export class TestPools {
  readonly #run: RunPools;
  readonly #pools: readonly string[];
  readonly #user: PoolUser;
  readonly #held = new Map<string, HeldRow>();
  readonly #lost = new Map<string, Set<string>>();
  readonly #uses: PoolUse[] = [];

  constructor(run: RunPools, { file, name, pools }: PoolTest) {
    this.#run = run;
    this.#pools = pools;
    this.#user = {
      runId: run.runId,
      testFile: displayPath(file, run.project.config.root),
      testName: name,
    };
  }

  reserve(pools = this.#pools): boolean {
    try {
      this.#claim(pools);
      return true;
    } catch {
      return false;
    }
  }

  use(pools: readonly string[]): void {
    this.#claim([...new Set([...this.#pools, ...pools])]);
    for (const pool of pools) {
      while (!this.#markUsed(pool)) this.#claim([pool]);
    }
  }

  take(reference: PoolReference): string {
    const problem = poolProblem(this.#run.library, reference);
    if (problem !== undefined) throw new Error(problem);
    this.use([reference.pool]);
    return this.read(reference);
  }

  read({ pool, column }: PoolReference): string {
    this.#claim([pool]);
    return this.#held.get(pool)?.row.values[column] as string;
  }

  renew(): boolean {
    const pools = new Set([...this.#pools, ...this.#held.keys()]);
    for (const [pool, { used }] of this.#held) {
      if (used) this.#held.delete(pool);
    }
    return this.reserve([...pools]);
  }

  finish(): PoolUse[] {
    for (const [pool, { row, used }] of this.#held) {
      if (!used) this.#run.store.release(pool, [row.key], this.#user.runId);
    }
    this.#held.clear();
    return this.#uses;
  }

  #claim(pools: readonly string[]): void {
    const wanted = pools.filter((pool) => !this.#held.has(pool));
    if (wanted.length === 0) return;
    const { store } = this.#run;
    const claimed = store.together(() => {
      const keys = wanted.map((pool) => ({
        pool,
        key: store.claim(pool, this.#user, this.#lost.get(pool) ?? new Set()),
      }));
      const missing = keys.filter(({ key }) => key === undefined);
      if (missing.length > 0) {
        throw this.#run.shortageOf(missing.map(({ pool }) => pool));
      }
      return keys.map(({ pool, key }) => ({
        pool,
        row: this.#run.rowOf(pool, key as string),
      }));
    });
    for (const { pool, row } of claimed) {
      this.#held.set(pool, { row, used: false });
      this.#hideSecrets(pool, row);
    }
  }

  #markUsed(pool: string): boolean {
    const held = this.#held.get(pool);
    if (!held) return false;
    if (held.used) return true;
    const { row } = held;
    if (!this.#run.store.use(pool, row.key, this.#user)) {
      this.#lost.set(pool, (this.#lost.get(pool) ?? new Set()).add(row.key));
      this.#held.delete(pool);
      return false;
    }
    held.used = true;
    const settings = this.#run.project.config.pools;
    this.#uses.push({
      pool,
      row: row.number,
      values: shownValues(settings, pool, row.values),
    });
    return true;
  }

  #hideSecrets(pool: string, { values }: PoolRow): void {
    const { config, secrets } = this.#run.project;
    for (const [column, value] of Object.entries(values)) {
      if (isSecretColumn(config.pools, pool, column)) {
        secrets.add("secret", value);
      }
    }
  }
}
