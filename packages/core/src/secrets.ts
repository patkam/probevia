const maskText = "••••";
const secretName =
  /(token|password|passwd|secret|api_?key|private_?key|รหัสผ่าน|ความลับ)/i;
const shortestPlainValue = 4;

export function looksSecret(name: string): boolean {
  return secretName.test(name);
}

export function hideIfSecret(name: string, value: string): string {
  return looksSecret(name) ? maskText : value;
}

export class SecretRegistry {
  readonly #values = new Set<string>();

  add(name: string, value: string): void {
    const longEnough = value.length >= shortestPlainValue;
    if (value !== "" && (longEnough || looksSecret(name))) {
      this.#values.add(value);
    }
  }

  mask(text: string): string {
    return [...this.#values]
      .sort((left, right) => right.length - left.length)
      .reduce((masked, value) => masked.replaceAll(value, maskText), text);
  }
}
