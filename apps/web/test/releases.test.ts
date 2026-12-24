import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  fetchReleases,
  readReleases,
  releasesApi,
  splitNotes,
  toReleases,
} from "../src/releases";

const asset = (name: string, digest?: string) => ({
  name,
  browser_download_url: `https://example.test/${name}`,
  size: 74_700_000,
  digest,
});

const release = (tag: string, date: string, more = {}) => ({
  tag_name: tag,
  html_url: `https://example.test/${tag}`,
  draft: false,
  prerelease: false,
  published_at: date,
  body: "# Probevia\n\nรุ่นแรก\n\n## English\n\nFirst version",
  assets: [],
  ...more,
});

it("lists published releases, newest first", () => {
  const found = toReleases([
    release("v0.1.0", "2027-01-01T00:00:00Z"),
    release("v0.2.0", "2027-02-01T00:00:00Z"),
    release("v0.3.0", "2027-03-01T00:00:00Z", { draft: true }),
    release("v0.4.0-beta", "2027-04-01T00:00:00Z", { prerelease: true }),
  ]);
  expect(found.map(({ version }) => version)).toEqual(["0.2.0", "0.1.0"]);
});

it("knows the installers by their names and keeps the checksum", () => {
  const [found] = toReleases([
    release("v0.1.0", "2027-01-01T00:00:00Z", {
      assets: [
        asset("Probevia_0.1.0_x64_en-US.msi", "sha256:abc"),
        asset("Probevia_0.1.0_aarch64.dmg"),
        asset("Probevia_0.1.0_x64.dmg"),
        asset("notes.txt"),
      ],
    }),
  ]);
  expect(found?.files.map(({ kind, sha256 }) => [kind, sha256])).toEqual([
    ["msi", "abc"],
    ["dmgArm", undefined],
    ["dmgIntel", undefined],
  ]);
});

it("splits the notes by language", () => {
  expect(
    splitNotes("# Title\r\n\r\nไทย\r\n\r\n## English\r\n\r\nHello"),
  ).toEqual({
    th: "ไทย",
    en: "Hello",
  });
  expect(splitNotes("ไทยอย่างเดียว")).toEqual({
    th: "ไทยอย่างเดียว",
    en: "ไทยอย่างเดียว",
  });
});

it("asks GitHub with a token when there is one", async () => {
  const request = vi.fn(async () =>
    Response.json([release("v0.1.0", "2027-01-01T00:00:00Z", { body: null })]),
  );
  const found = await fetchReleases({ token: "t", required: true, request });
  expect(found).toHaveLength(1);
  expect(request).toHaveBeenCalledWith(
    releasesApi,
    expect.objectContaining({
      headers: expect.objectContaining({ authorization: "Bearer t" }),
    }),
  );
});

it("builds without releases on a developer's machine, but not on the server", async () => {
  const request = async () => new Response("", { status: 403 });
  const warn = vi.fn();
  expect(await fetchReleases({ required: false, request, warn })).toEqual([]);
  expect(warn).toHaveBeenCalledOnce();
  await expect(fetchReleases({ required: true, request })).rejects.toThrow(
    "403",
  );
});

it("reads the file from the build, or nothing when it is missing", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "releases-")), "r.json");
  expect(await readReleases(file)).toEqual([]);
  await writeFile(file, '[{"version":"0.1.0"}]');
  expect(await readReleases(file)).toEqual([{ version: "0.1.0" }]);
});
