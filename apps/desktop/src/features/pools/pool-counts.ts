import type { PoolSummary } from "@probevia/protocol";

export const totalOf = ({ available, reserved, used }: PoolSummary) =>
  available + reserved + used;

export const runsLow = ({ available, warnAt, problems }: PoolSummary) =>
  problems.length === 0 && (available === 0 || available <= warnAt);
