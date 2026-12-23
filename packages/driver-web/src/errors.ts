import { StepError } from "@probevia/core";

const blockers: [RegExp, string][] = [
  [/intercepts pointer events/, "มี element อื่นบังอยู่"],
  [/element is not visible/, "element ถูกซ่อนอยู่"],
  [/element is not enabled/, "element ถูกปิดใช้งานอยู่ (disabled)"],
  [/element is not editable/, "element แก้ไขไม่ได้ (readonly)"],
  [/did not find some options/, "ไม่มีตัวเลือกนี้ในรายการ"],
];

function manyMatches(count: number | string): string {
  return `เจอ ${count} element ที่ตรงกัน ระบุ locator ให้เหลือตัวเดียว`;
}

export function severalFound(count: number | string): StepError {
  return new StepError(manyMatches(count), {
    kind: "severalFound",
    actual: String(count),
  });
}

export function toStepError(error: unknown): StepError {
  if (error instanceof StepError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const many = /strict mode violation.*resolved to (\d+) elements/s.exec(
    message,
  );
  if (many) return severalFound(many[1] as string);
  const blocker = blockers.find(([pattern]) => pattern.test(message));
  if (blocker) return new StepError(blocker[1], { kind: "blocked" });
  const [firstLine = ""] = message.split("\n");
  return new StepError(
    firstLine.replace(/^\w+\.\w+: /, ""),
    /timeout \d+ms exceeded/i.test(firstLine) ? { kind: "timeout" } : undefined,
  );
}

export function explain(error: unknown): string {
  return toStepError(error).message;
}
