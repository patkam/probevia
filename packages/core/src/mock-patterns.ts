const special = /[.+^${}()|[\]\\?]/g;
const wildcards = /\*\*|\*/g;

function compile(pattern: string): (url: string) => boolean {
  const source = pattern
    .replace(special, "\\$&")
    .replace(wildcards, (found) => (found === "**" ? ".*" : "[^/]*"));
  const whole = new RegExp(`^${source}$`, "i");
  const withQuery = pattern.includes("?");
  return (url) => whole.test(url.replace(withQuery ? /#.*$/s : /[?#].*$/s, ""));
}

export function compilePatterns(
  patterns: readonly string[],
): (url: string) => boolean {
  const checks = patterns.map(compile);
  return (url) => /^https?:/i.test(url) && checks.some((check) => check(url));
}

export function patternOf(url: string | { regex: string }): string | undefined {
  if (typeof url !== "string") return undefined;
  const path = url
    .replace(/\/\*$/, "/**")
    .split("/")
    .map((part) => (part.startsWith(":") ? "*" : part))
    .join("/");
  return `**${path}`;
}
