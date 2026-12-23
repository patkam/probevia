const blockers: [RegExp, string][] = [
  [/intercepts pointer events/, "มี element อื่นบังอยู่"],
  [/element is not visible/, "element ถูกซ่อนอยู่"],
  [/element is not enabled/, "element ถูกปิดใช้งานอยู่ (disabled)"],
  [/element is not editable/, "element แก้ไขไม่ได้ (readonly)"],
  [/did not find some options/, "ไม่มีตัวเลือกนี้ในรายการ"],
];

export function manyMatches(count: number | string): string {
  return `เจอ ${count} element ที่ตรงกัน ระบุ locator ให้เหลือตัวเดียว`;
}

export function explain(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const many = /strict mode violation.*resolved to (\d+) elements/s.exec(
    message,
  );
  if (many) return manyMatches(many[1] as string);
  const blocker = blockers.find(([pattern]) => pattern.test(message));
  if (blocker) return blocker[1];
  const [firstLine = ""] = message.split("\n");
  return firstLine.replace(/^\w+\.\w+: /, "");
}
