import type { Language } from "@probevia/messages";

export function newThings(notes: string, language: Language): string[] {
  const [thai = "", english = thai] = notes
    .replace(/\r\n/g, "\n")
    .split(/^## English\s*$/m);
  return (language === "th" ? thai : english)
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) =>
      line
        .slice(2)
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/\*\*|`/g, "")
        .trim(),
    );
}
