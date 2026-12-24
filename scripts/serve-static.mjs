import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const [folder = "out", port = "3000"] = process.argv.slice(2);
const root = resolve(process.cwd(), folder);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

async function fileFor(url) {
  const path = decodeURIComponent(new URL(url, "http://local").pathname);
  const target = normalize(join(root, path));
  if (!target.startsWith(root)) return undefined;
  for (const candidate of [target, join(target, "index.html")]) {
    const info = await stat(candidate).catch(() => undefined);
    if (info?.isFile()) return candidate;
  }
  return undefined;
}

createServer(async (request, response) => {
  const file = (await fileFor(request.url ?? "/")) ?? join(root, "404.html");
  const missing = file.endsWith("404.html") && !request.url?.includes("404");
  response.writeHead(missing ? 404 : 200, {
    "Content-Type": types[extname(file)] ?? "application/octet-stream",
  });
  createReadStream(file).pipe(response);
}).listen(Number(port), () => {
  console.log(`เปิด http://localhost:${port}/ ได้แล้ว`);
});
