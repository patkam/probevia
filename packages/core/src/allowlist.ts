import type { ResolvedConfig } from "./config.js";

const emptyPage = "about:blank";

export function defaultAllowlist(targets: ResolvedConfig["targets"]): string[] {
  const hosts = Object.values(targets).flatMap(({ baseUrl }) =>
    URL.canParse(baseUrl) ? [new URL(baseUrl).host] : [],
  );
  return [...new Set(hosts)].filter((host) => host !== "");
}

function allows(entry: string, { hostname, port, protocol }: URL): boolean {
  const wildcard = entry.startsWith("*.");
  const address = `http://${wildcard ? entry.slice(2) : entry}`;
  if (!URL.canParse(address)) return false;
  const allowed = new URL(address);
  const [, requiredPort] = /:(\d+)$/.exec(address) ?? [];
  const actualPort = port || (protocol === "https:" ? "443" : "80");
  if (requiredPort !== undefined && Number(requiredPort) !== Number(actualPort))
    return false;
  return wildcard
    ? hostname.endsWith(`.${allowed.hostname}`)
    : hostname === allowed.hostname;
}

export function isAllowedUrl(
  url: string,
  allowlist: readonly string[],
): boolean {
  if (url === emptyPage) return true;
  if (!URL.canParse(url)) return false;
  const parsed = new URL(url);
  return (
    ["http:", "https:"].includes(parsed.protocol) &&
    allowlist.some((entry) => allows(entry, parsed))
  );
}

export function refusalFor(
  url: string,
  allowlist: readonly string[],
): string | undefined {
  if (isAllowedUrl(url, allowlist)) return undefined;
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  const listed = allowlist.length > 0 ? allowlist.join(", ") : "ยังไม่มี";
  if (!parsed || !["http:", "https:"].includes(parsed.protocol)) {
    return "เปิดได้เฉพาะ URL ที่ขึ้นต้นด้วย http:// หรือ https://";
  }
  return `ไม่อนุญาตให้เปิด ${parsed.host} โดเมนที่อนุญาตคือ ${listed} ถ้าต้องการใช้เว็บนี้ ให้เจ้าของ project เพิ่ม "${parsed.host}" ใน mcp.allowlist ของ probevia.config.yaml`;
}
