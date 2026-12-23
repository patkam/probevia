import { StepError } from "./step-error.js";

export interface TimeLimits {
  graceMs?: number;
  stop?: AbortSignal | undefined;
  stopGraceMs?: number;
}

export async function withinTime<Value>(
  timeoutMs: number,
  action: (signal: AbortSignal) => Promise<Value>,
  { graceMs = 500, stop, stopGraceMs = 0 }: TimeLimits = {},
): Promise<Value> {
  stop?.throwIfAborted();
  const controller = new AbortController();
  const error = new StepError(`เกินเวลา ${timeoutMs} ms`, {
    kind: "timeout",
  });
  const abortTimer = setTimeout(() => controller.abort(error), timeoutMs);
  let giveUpTimer: NodeJS.Timeout | undefined;
  let stopTimer: NodeJS.Timeout | undefined;
  let halt = () => {};
  const expired = new Promise<never>((_, reject) => {
    giveUpTimer = setTimeout(() => reject(error), timeoutMs + graceMs);
    halt = () => {
      controller.abort(stop?.reason);
      stopTimer = setTimeout(() => reject(stop?.reason), stopGraceMs);
    };
  });
  stop?.addEventListener("abort", halt, { once: true });
  try {
    return await Promise.race([action(controller.signal), expired]);
  } finally {
    stop?.removeEventListener("abort", halt);
    clearTimeout(abortTimer);
    clearTimeout(giveUpTimer);
    clearTimeout(stopTimer);
  }
}

export async function untilStopped<Value>(
  action: Promise<Value>,
  stop: AbortSignal | undefined,
): Promise<Value> {
  if (!stop) return action;
  let halt = () => {};
  const stopped = new Promise<never>((_, reject) => {
    halt = () => reject(stop.reason);
  });
  stop.addEventListener("abort", halt, { once: true });
  if (stop.aborted) halt();
  try {
    return await Promise.race([action, stopped]);
  } finally {
    stop.removeEventListener("abort", halt);
  }
}
