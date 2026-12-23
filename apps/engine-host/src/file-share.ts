import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, relative } from "node:path";
import { pipeline } from "node:stream/promises";

const types: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".har": "application/json",
};

interface Range {
  start: number;
  end: number;
}

function rangeOf(header: string | undefined, size: number): Range | undefined {
  const [, first = "", last = ""] =
    /^bytes=(\d*)-(\d*)$/.exec(header ?? "") ?? [];
  if (first === "" && last === "") return undefined;
  if (first === "")
    return { start: Math.max(0, size - Number(last)), end: size - 1 };
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
  return { start: Number(first), end };
}

export class FileShare {
  readonly #folders = new Map<string, string>();

  share(folder: string): string {
    const known = [...this.#folders].find(([, shared]) => shared === folder);
    const id = known?.[0] ?? randomBytes(24).toString("hex");
    this.#folders.set(id, folder);
    return `/files/${id}/`;
  }

  async #find(url: string): Promise<string | undefined> {
    const [, id = "", path = ""] = /^\/files\/(\w+)\/(.+)$/.exec(url) ?? [];
    const folder = this.#folders.get(id);
    if (folder === undefined) return undefined;
    try {
      const root = await realpath(folder);
      const file = await realpath(join(root, decodeURIComponent(path)));
      const inside = !/^\.\.|^$/.test(relative(root, file));
      const shown = inside && extname(file) in types;
      return shown && (await stat(file)).isFile() ? file : undefined;
    } catch {
      return undefined;
    }
  }

  async answer(request: IncomingMessage, response: ServerResponse) {
    const file = await this.#find(request.url ?? "");
    if (file === undefined || request.method !== "GET") {
      response.writeHead(404).end();
      return;
    }
    const { size } = await stat(file);
    const range = rangeOf(request.headers.range, size);
    const headers = {
      "accept-ranges": "bytes",
      "access-control-allow-origin": "*",
      "cache-control": "no-store",
      "content-type": types[extname(file)],
      "x-content-type-options": "nosniff",
    };
    if (range && range.start > range.end) {
      response.writeHead(416, { "content-range": `bytes */${size}` }).end();
      return;
    }
    const { start, end } = range ?? { start: 0, end: size - 1 };
    response.writeHead(range ? 206 : 200, {
      ...headers,
      "content-length": Math.max(0, end - start + 1),
      ...(range ? { "content-range": `bytes ${start}-${end}/${size}` } : {}),
    });
    if (size === 0) {
      response.end();
      return;
    }
    await pipeline(createReadStream(file, { start, end }), response).catch(() =>
      response.destroy(),
    );
  }
}
