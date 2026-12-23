const defaultGraceMs = 500;

export async function withinTime<Value>(
  timeoutMs: number,
  action: (signal: AbortSignal) => Promise<Value>,
  graceMs = defaultGraceMs,
): Promise<Value> {
  const controller = new AbortController();
  const error = new Error(`เกินเวลา ${timeoutMs} ms`);
  const abortTimer = setTimeout(() => controller.abort(error), timeoutMs);
  let giveUpTimer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    giveUpTimer = setTimeout(() => reject(error), timeoutMs + graceMs);
  });
  try {
    return await Promise.race([action(controller.signal), expired]);
  } finally {
    clearTimeout(abortTimer);
    clearTimeout(giveUpTimer);
  }
}
