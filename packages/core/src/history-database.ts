import { existsSync, readdirSync, readFileSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import { ProbeviaError } from "./diagnostics.js";

export const historyFileName = "history.db";

const migrationsFolder = new URL("../migrations/", import.meta.url);
const waitForLockMs = 10_000;
const openTries = 20;
const retryAfterMs = 25;
const lockedCodes = new Set([5, 6]);
const brokenCodes = new Set([11, 26]);

type Sqlite = typeof import("node:sqlite");

let sqlite: Sqlite | undefined;

function loadSqlite(): Sqlite {
  if (sqlite) return sqlite;
  const { emitWarning } = process;
  process.emitWarning = () => {};
  try {
    sqlite = process.getBuiltinModule("node:sqlite");
  } finally {
    process.emitWarning = emitWarning;
  }
  return sqlite;
}

const resultCode = (error: unknown) =>
  Number((error as { errcode?: number }).errcode ?? 0) & 0xff;

export function inTransaction<Value>(
  database: DatabaseSync,
  action: () => Value,
): Value {
  database.exec("BEGIN IMMEDIATE");
  try {
    const value = action();
    database.exec("COMMIT");
    return value;
  } catch (error) {
    if (database.isTransaction) database.exec("ROLLBACK");
    throw error;
  }
}

function versionOf(database: DatabaseSync): number {
  const row = database.prepare("PRAGMA user_version").get();
  return Number(row?.user_version);
}

function migrate(database: DatabaseSync): void {
  const files = readdirSync(migrationsFolder)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  if (versionOf(database) === files.length) return;
  inTransaction(database, () => {
    const version = versionOf(database);
    if (version > files.length) {
      throw new ProbeviaError({
        message: "history.db มาจาก Probevia รุ่นใหม่กว่า ให้อัปเดต Probevia",
      });
    }
    for (const name of files.slice(version)) {
      database.exec(readFileSync(new URL(name, migrationsFolder), "utf8"));
    }
    database.exec(`PRAGMA user_version = ${files.length}`);
  });
}

class BrokenHistory extends Error {}

function checkAll(database: DatabaseSync): void {
  const result = database.prepare("PRAGMA quick_check").get();
  if (result?.quick_check !== "ok") throw new BrokenHistory();
}

function open(path: string, check: boolean): DatabaseSync {
  const { DatabaseSync } = loadSqlite();
  const database = new DatabaseSync(path, {
    enableForeignKeyConstraints: true,
  });
  try {
    database.exec(`PRAGMA busy_timeout = ${waitForLockMs}`);
    if (check) checkAll(database);
    database.exec("PRAGMA journal_mode = WAL");
    database.exec("PRAGMA synchronous = NORMAL");
    migrate(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

const isBroken = (error: unknown) =>
  error instanceof BrokenHistory || brokenCodes.has(resultCode(error));

async function setAside(path: string): Promise<void> {
  await rename(path, `${path}.broken`);
  await rm(`${path}-wal`, { force: true });
  await rm(`${path}-shm`, { force: true });
}

export async function openHistory(
  resultsDir: string,
  { check = false } = {},
): Promise<DatabaseSync> {
  if (!existsSync(resultsDir)) return open(":memory:", false);
  const path = join(resultsDir, historyFileName);
  for (let tries = 1; ; tries += 1) {
    try {
      return open(path, check);
    } catch (error) {
      if (tries === openTries) throw error;
      if (isBroken(error)) await setAside(path);
      else if (lockedCodes.has(resultCode(error)))
        await sleep(retryAfterMs * tries);
      else throw error;
    }
  }
}
