export const maskText = "••••";
const secretName =
  /(token|password|passwd|secret|api[_-]?key|private[_-]?key|รหัสผ่าน|ความลับ)/i;
const shortestPlainValue = 4;

export function looksSecret(name: string): boolean {
  return secretName.test(name);
}

export function hideIfSecret(name: string, value: string): string {
  return looksSecret(name) ? maskText : value;
}

const htmlEntities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

function writtenForms(value: string): string[] {
  const wellFormed = value.replace(/\p{Surrogate}/gu, "\ufffd");
  return [
    value,
    encodeURI(wellFormed),
    encodeURIComponent(wellFormed),
    new URLSearchParams([["", value]]).toString().slice(1),
    JSON.stringify(value).slice(1, -1),
    value.replace(/[&<>"]/g, (char) => htmlEntities[char] as string),
  ];
}

export class SecretRegistry {
  readonly #forms = new Set<string>();
  #longestFirst: string[] = [];

  add(name: string, value: string): void {
    const longEnough = value.length >= shortestPlainValue;
    if (value !== "" && (longEnough || looksSecret(name))) {
      for (const form of writtenForms(value)) this.#forms.add(form);
      this.#longestFirst = [...this.#forms].sort(
        (left, right) => right.length - left.length,
      );
    }
  }

  mask(text: string): string {
    return this.#longestFirst.reduce(
      (masked, form) => masked.replaceAll(form, maskText),
      text,
    );
  }
}
