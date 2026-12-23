const names = new Set([
  "launch",
  "clipboard",
  "dialog",
  "axRole",
  "axTitle",
  "axIdentifier",
  "axDescription",
  "automationId",
  "controlType",
  "className",
]);

export function isDesktopOnly(name: string): boolean {
  return names.has(name);
}

export function desktopOnly(name: string): string {
  return `"${name}" ใช้กับแอป desktop ซึ่งเวอร์ชันนี้ยังไม่รองรับ`;
}
