import { hostname } from "node:os";
import type { DatabaseSync } from "node:sqlite";
import { inTransaction } from "./history-database.js";
import {
  type PoolSeed,
  type PoolSettingsByName,
  shownValues,
  withoutEnvironment,
} from "./pool-files.js";

export type PoolRowStatus = "available" | "reserved" | "used";

export interface PoolCounts {
  available: number;
  reserved: number;
  used: number;
}

export interface PoolRowState {
  key: string;
  status: PoolRowStatus;
  runId?: string;
  testFile?: string;
  testName?: string;
  updatedAt: string;
}

export interface PoolUser {
  runId: string;
  testFile: string;
  testName: string;
}

const forgottenAfterMs = 120_000;
const now = () => new Date().toISOString();

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export class PoolStore {
  readonly #database: DatabaseSync;
  readonly #environment: string;

  constructor(database: DatabaseSync, environment: string) {
    this.#database = database;
    this.#environment = environment;
  }

  together<Value>(action: () => Value): Value {
    return inTransaction(this.#database, action);
  }

  sync(seeds: readonly PoolSeed[], settings: PoolSettingsByName): void {
    this.together(() => {
      for (const seed of seeds) this.#sync(seed, settings);
    });
  }

  #sync({ name, rows }: PoolSeed, settings: PoolSettingsByName): void {
    const place = [this.#environment, name] as const;
    const isNew = !this.#database
      .prepare("SELECT 1 FROM pool_rows WHERE environment = ? AND pool = ?")
      .get(...place);
    this.#database
      .prepare(
        `UPDATE pool_rows SET removed = 1
         WHERE environment = ? AND pool = ? AND removed = 0
           AND row_key NOT IN (SELECT value FROM json_each(?))`,
      )
      .run(...place, JSON.stringify(rows.map(({ key }) => key)));
    const keep = this.#database.prepare(
      `INSERT INTO pool_rows (environment, pool, row_key, position, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET position = excluded.position, removed = 0
       WHERE position <> excluded.position OR removed = 1`,
    );
    for (const { key, number } of rows) keep.run(...place, key, number, now());
    if (!isNew) return;
    const earlier = this.#database.prepare(
      `SELECT t.run_id, t.file, t.name, t.started_at
       FROM pool_uses u JOIN test_results t ON t.id = u.test_id
       JOIN runs r ON r.id = t.run_id
       WHERE u.pool = ? AND u.row_values = ? AND r.environment IS ?
       ORDER BY t.started_at DESC LIMIT 1`,
    );
    const restore = this.#database.prepare(
      `UPDATE pool_rows SET status = 'used', run_id = ?, test_file = ?,
         test_name = ?, updated_at = ?
       WHERE environment = ? AND pool = ? AND row_key = ?`,
    );
    const environment =
      this.#environment === withoutEnvironment ? null : this.#environment;
    for (const { key, values } of rows) {
      const shown = shownValues(settings, name, values);
      if (Object.keys(shown).length === 0) continue;
      const use = earlier.get(name, JSON.stringify(shown), environment);
      if (!use) continue;
      restore.run(
        String(use.run_id),
        String(use.file),
        String(use.name),
        String(use.started_at),
        ...place,
        key,
      );
    }
  }

  releaseDeadRuns(): void {
    const host = hostname();
    const oldest = Date.now() - forgottenAfterMs;
    this.together(() => {
      const runs = this.#database.prepare("SELECT * FROM pool_runs").all();
      for (const run of runs) {
        const gone = run.host === host && !isRunning(Number(run.pid));
        if (gone || Number(run.seen_at) < oldest) {
          this.endRun(String(run.run_id));
        }
      }
      this.#database.exec(
        `UPDATE pool_rows SET status = 'available', run_id = NULL,
           test_file = NULL, test_name = NULL
         WHERE status = 'reserved'
           AND run_id NOT IN (SELECT run_id FROM pool_runs)`,
      );
    });
  }

  beginRun(runId: string): void {
    this.#database
      .prepare("INSERT INTO pool_runs VALUES (?, ?, ?, ?)")
      .run(runId, hostname(), process.pid, Date.now());
  }

  keepAlive(runId: string): void {
    this.#database
      .prepare("UPDATE pool_runs SET seen_at = ? WHERE run_id = ?")
      .run(Date.now(), runId);
  }

  isLive(runId: string): boolean {
    return (
      this.#database
        .prepare("SELECT 1 FROM pool_runs WHERE run_id = ?")
        .get(runId) !== undefined
    );
  }

  endRun(runId: string): void {
    this.#database.prepare("DELETE FROM pool_runs WHERE run_id = ?").run(runId);
  }

  claim(
    pool: string,
    { runId, testFile, testName }: PoolUser,
    except: ReadonlySet<string>,
  ): string | undefined {
    const row = this.#database
      .prepare(
        `UPDATE pool_rows SET status = 'reserved', run_id = ?, test_file = ?,
           test_name = ?, updated_at = ?
         WHERE environment = ? AND pool = ? AND row_key = (
           SELECT row_key FROM pool_rows
           WHERE environment = ? AND pool = ? AND status = 'available'
             AND removed = 0
             AND row_key NOT IN (SELECT value FROM json_each(?))
           ORDER BY position LIMIT 1
         )
         RETURNING row_key`,
      )
      .get(
        runId,
        testFile,
        testName,
        now(),
        this.#environment,
        pool,
        this.#environment,
        pool,
        JSON.stringify([...except]),
      );
    return row === undefined ? undefined : String(row.row_key);
  }

  use(pool: string, key: string, user: PoolUser): boolean {
    const { changes } = this.#database
      .prepare(
        `UPDATE pool_rows SET status = 'used', updated_at = ?
         WHERE environment = ? AND pool = ? AND row_key = ?
           AND status = 'reserved' AND run_id = ? AND test_file = ?
           AND test_name = ?`,
      )
      .run(
        now(),
        this.#environment,
        pool,
        key,
        user.runId,
        user.testFile,
        user.testName,
      );
    return changes === 1;
  }

  release(pool: string, keys: readonly string[], runId?: string): number {
    const { changes } = this.#database
      .prepare(
        `UPDATE pool_rows SET status = 'available', run_id = NULL,
           test_file = NULL, test_name = NULL, updated_at = ?
         WHERE environment = ? AND pool = ? AND status = 'reserved'
           AND row_key IN (SELECT value FROM json_each(?))
           AND run_id = coalesce(?, run_id)`,
      )
      .run(now(), this.#environment, pool, JSON.stringify(keys), runId ?? null);
    return Number(changes);
  }

  releaseRun(pool: string, runId: string): number {
    const { changes } = this.#database
      .prepare(
        `UPDATE pool_rows SET status = 'available', run_id = NULL,
           test_file = NULL, test_name = NULL, updated_at = ?
         WHERE environment = ? AND pool = ? AND run_id = ?`,
      )
      .run(now(), this.#environment, pool, runId);
    return Number(changes);
  }

  counts(pool: string): PoolCounts {
    const rows = this.#database
      .prepare(
        `SELECT status, count(*) AS count FROM pool_rows
         WHERE environment = ? AND pool = ? AND removed = 0 GROUP BY status`,
      )
      .all(this.#environment, pool);
    return {
      available: 0,
      reserved: 0,
      used: 0,
      ...Object.fromEntries(
        rows.map(({ status, count }) => [String(status), Number(count)]),
      ),
    };
  }

  rows(pool: string): Map<string, PoolRowState> {
    const rows = this.#database
      .prepare("SELECT * FROM pool_rows WHERE environment = ? AND pool = ?")
      .all(this.#environment, pool);
    return new Map(
      rows.map((row) => [
        String(row.row_key),
        {
          key: String(row.row_key),
          status: row.status as PoolRowStatus,
          ...(row.run_id === null
            ? {}
            : {
                runId: String(row.run_id),
                testFile: String(row.test_file),
                testName: String(row.test_name),
              }),
          updatedAt: String(row.updated_at),
        },
      ]),
    );
  }
}
