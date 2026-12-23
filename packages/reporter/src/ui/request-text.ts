import {
  type HarContent,
  type HarEntry,
  type HarRequest,
  outcomeOf,
} from "@probevia/schema";

const jsonToken = /"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g;
const skippedInCurl = /^(:|(host|content-length|connection|accept-encoding)$)/i;

function indentJson(text: string): string {
  const tokens = text.match(jsonToken) ?? [];
  let depth = 0;
  let output = "";
  const newLine = () => `\n${"  ".repeat(depth)}`;
  for (const [index, token] of tokens.entries()) {
    const previous = tokens[index - 1] ?? "";
    const opened = previous === "{" || previous === "[";
    if (token === "}" || token === "]") {
      depth -= 1;
      output += opened ? token : newLine() + token;
      continue;
    }
    if (opened || previous === ",") output += newLine();
    if (token === ":") output += ": ";
    else if (token.startsWith('"')) output += JSON.stringify(JSON.parse(token));
    else output += token;
    if (token === "{" || token === "[") depth += 1;
  }
  return output;
}

export function readable(text: string): string {
  try {
    JSON.parse(text);
    return indentJson(text);
  } catch {
    return text;
  }
}

export function isText({ text, encoding }: HarContent): boolean {
  return text !== undefined && encoding !== "base64";
}

export function rawQuery(url: string): string {
  const [withoutHash = ""] = url.split("#");
  const start = withoutHash.indexOf("?");
  return start === -1 ? "" : withoutHash.slice(start + 1);
}

export function shortUrl(url: string): string {
  try {
    const { pathname, search } = new URL(url);
    return decodeURI(pathname + search);
  } catch {
    return url;
  }
}

function quote(text: string): string {
  return `'${text.replaceAll("'", "'\\''")}'`;
}

export function toCurl({ method, url, headers, postData }: HarRequest): string {
  const usual = postData?.text === undefined ? "GET" : "POST";
  return [
    `curl ${quote(url)}`,
    ...(method === usual ? [] : [`-X ${quote(method)}`]),
    ...headers
      .filter(({ name }) => !skippedInCurl.test(name))
      .map(({ name, value }) => `-H ${quote(`${name}: ${value}`)}`),
    ...(postData?.text ? [`--data-raw ${quote(postData.text)}`] : []),
    "--compressed",
  ].join(" \\\n  ");
}

export type StatusGroup = "2xx" | "3xx" | "4xx" | "5xx" | "failed" | "other";

export function statusGroupOf({ response }: HarEntry): StatusGroup {
  const { status } = response;
  if (status >= 200 && status < 600) {
    return `${Math.floor(status / 100)}xx` as StatusGroup;
  }
  return outcomeOf(response) === "failed" ? "failed" : "other";
}

export function typeOf({ _resourceType, response }: HarEntry): string {
  const [mimeType = ""] = response.content.mimeType.split(";");
  return _resourceType ?? (mimeType || "other");
}
