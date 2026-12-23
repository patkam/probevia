import {
  importPool,
  listPools,
  type PoolProject,
  readConfig,
  readPoolRows,
  releasePoolRows,
  updateConfig,
} from "@probevia/core";
import type { MethodResults, ParamsOf } from "@probevia/protocol";
import { toProblem } from "./failures.js";
import { configOf } from "./projects.js";

async function projectOf({
  path,
  environment,
}: ParamsOf<"pool.list">): Promise<PoolProject> {
  const config = await readConfig(configOf(path));
  return { root: path, config, environment };
}

export async function readPools(
  params: ParamsOf<"pool.list">,
): Promise<MethodResults["pool.list"]> {
  const pools = await listPools(await projectOf(params));
  return pools.map((pool) => ({
    ...pool,
    problems: pool.problems.map(toProblem),
  }));
}

export async function readRows({
  pool,
  ...place
}: ParamsOf<"pool.rows">): Promise<MethodResults["pool.rows"]> {
  return readPoolRows(await projectOf(place), pool);
}

export async function importRows({
  pool,
  source,
  ...place
}: ParamsOf<"pool.import">): Promise<MethodResults["pool.import"]> {
  return importPool(await projectOf(place), pool, source);
}

export async function releaseRows({
  pool,
  rows,
  ...place
}: ParamsOf<"pool.release">): Promise<MethodResults["pool.release"]> {
  return {
    released: await releasePoolRows(await projectOf(place), pool, rows),
  };
}

export async function setWarnAt({
  path,
  pool,
  warnAt,
}: ParamsOf<"pool.setWarnAt">): Promise<null> {
  const change = { path: ["pools", pool, "warnAt"] as const, value: warnAt };
  await updateConfig(configOf(path), [change]);
  return null;
}
