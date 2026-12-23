const unitInMs = { ms: 1, s: 1000, m: 60_000 } as const;

export function parseDuration(text: string): number {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m)$/.exec(text);
  if (!match) throw new RangeError(`ระยะเวลา "${text}" ใช้ไม่ได้`);
  return Number(match[1]) * unitInMs[match[2] as keyof typeof unitInMs];
}
