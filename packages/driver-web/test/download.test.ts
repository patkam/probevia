import { readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { relative, sep } from "node:path";
import { crc32 } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import { registry } from "../src/browsers.js";
import { type DownloadProgress, downloadBrowser } from "../src/index.js";

const folder = await vi.hoisted(async () => {
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const path = await mkdtemp(join(tmpdir(), "probevia-browsers-"));
  process.env.PLAYWRIGHT_BROWSERS_PATH = path;
  return path;
});

const parts = ["firefox", "ffmpeg", "winldd"];
const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const undo of cleanups.splice(0).reverse()) await undo();
  await rm(folder, { recursive: true, force: true, maxRetries: 5 });
});

function zip(name: string, data: Buffer): Buffer {
  const path = Buffer.from(name.split(sep).join("/"));
  const local = Buffer.alloc(30);
  const central = Buffer.alloc(46);
  const end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(0x031e, 4);
  central.writeUInt32LE((0o100755 << 16) >>> 0, 38);
  for (const [header, start] of [
    [local, 14],
    [central, 16],
  ] as const) {
    header.writeUInt32LE(crc32(data), start);
    header.writeUInt32LE(data.length, start + 4);
    header.writeUInt32LE(data.length, start + 8);
    header.writeUInt16LE(path.length, start + 12);
  }
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + path.length, 12);
  end.writeUInt32LE(local.length + path.length + data.length, 16);
  return Buffer.concat([local, path, data, central, path, end]);
}

async function downloadFrom(stall: boolean) {
  const files = new Map<string, Buffer>();
  const server = createServer(({ url = "" }, response) => {
    const name = parts.find((part) => url.includes(part)) ?? "";
    const body = files.get(name) ?? Buffer.alloc(0);
    response.writeHead(200, { "content-length": body.length });
    if (stall) response.write(body.subarray(0, body.length / 2));
    else response.end(body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  vi.stubEnv("PLAYWRIGHT_DOWNLOAD_HOST", `http://127.0.0.1:${port}`);
  vi.stubEnv("HTTPS_PROXY", undefined);
  for (const name of parts) {
    const { directory = "", executablePath } = registry.findExecutable(name);
    const path = relative(directory, executablePath() ?? "");
    files.set(name, zip(path, Buffer.alloc(3_000_000, 1)));
  }
}

it("downloads a browser and tells how far it is", async () => {
  await downloadFrom(false);
  const seen: DownloadProgress[] = [];
  expect(
    await downloadBrowser("firefox", {
      signal: new AbortController().signal,
      onProgress: (progress) => seen.push(progress),
    }),
  ).toBe(true);
  expect(seen[0]).toMatchObject({ file: 1, megabytes: 2.9 });
  expect(seen.at(-1)).toMatchObject({ percent: 100, megabytes: 2.9 });
  expect((await readdir(folder)).join()).toMatch(/ffmpeg.*firefox/);
}, 60_000);

it("leaves nothing behind when a download is cancelled", async () => {
  await downloadFrom(true);
  const controller = new AbortController();
  expect(
    await downloadBrowser("firefox", {
      signal: controller.signal,
      onProgress: () => controller.abort(),
    }),
  ).toBe(false);
  expect((await readdir(folder)).filter((name) => name !== ".links")).toEqual(
    [],
  );
  expect(
    await downloadBrowser("firefox", {
      signal: controller.signal,
      onProgress: () => {},
    }),
  ).toBe(false);
}, 60_000);
