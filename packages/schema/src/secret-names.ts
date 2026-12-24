const secretName =
  /(token|password|passwd|secret|api[_-]?key|private[_-]?key|รหัสผ่าน|ความลับ)/i;
const secretReference = /^\$\{env\.([A-Za-z_]\w*)\}$/;

export function looksSecret(name: string): boolean {
  return secretName.test(name);
}

export function secretBehind(value: unknown): string | undefined {
  return typeof value === "string"
    ? secretReference.exec(value)?.[1]
    : undefined;
}
