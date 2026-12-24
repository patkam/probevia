import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const fileKinds = {
  msi: /_x64.*\.msi$/i,
  dmgArm: /(aarch64|arm64)\.dmg$/i,
  dmgIntel: /(x64|x86_64)\.dmg$/i,
} as const;

export type FileKind = keyof typeof fileKinds;

export interface ReleaseFile {
  kind: FileKind;
  name: string;
  url: string;
  size: number;
  sha256?: string | undefined;
}

export interface Release {
  version: string;
  date: string;
  url: string;
  notes: { th: string; en: string };
  files: ReleaseFile[];
}

export const repository = "https://github.com/patkam/probevia";
export const releasesPage = `${repository}/releases`;
export const releasesApi =
  "https://api.github.com/repos/patkam/probevia/releases?per_page=100";
export const releasesFile = join(process.cwd(), ".releases.json");

const answerSchema = z.array(
  z.object({
    tag_name: z.string(),
    html_url: z.string(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    published_at: z.string().nullable(),
    body: z.string().nullish(),
    assets: z.array(
      z.object({
        name: z.string(),
        browser_download_url: z.string(),
        size: z.number(),
        digest: z.string().nullish(),
      }),
    ),
  }),
);

export function splitNotes(body: string): Release["notes"] {
  const [thai = "", english] = body
    .replace(/\r\n/g, "\n")
    .replace(/^# .*\n+/, "")
    .split(/^## English\s*$/m)
    .map((part) => part.trim());
  return { th: thai, en: english || thai };
}

export function toReleases(answer: unknown): Release[] {
  return answerSchema
    .parse(answer)
    .filter((release) => !release.draft && !release.prerelease)
    .map((release) => ({
      version: release.tag_name.replace(/^v/, ""),
      date: release.published_at ?? "",
      url: release.html_url,
      notes: splitNotes(release.body ?? ""),
      files: release.assets.flatMap((asset) => {
        const kinds = Object.keys(fileKinds) as FileKind[];
        const kind = kinds.find((name) => fileKinds[name].test(asset.name));
        if (!kind) return [];
        return {
          kind,
          name: asset.name,
          url: asset.browser_download_url,
          size: asset.size,
          sha256: asset.digest?.replace(/^sha256:/, ""),
        };
      }),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

interface FetchOptions {
  token?: string | undefined;
  required: boolean;
  request?: typeof fetch;
  warn?: (message: string) => void;
}

export async function fetchReleases({
  token,
  required,
  request = fetch,
  warn = console.warn,
}: FetchOptions): Promise<Release[]> {
  try {
    const answer = await request(releasesApi, {
      headers: {
        accept: "application/vnd.github+json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!answer.ok) throw new Error(`GitHub ตอบ ${answer.status}`);
    return toReleases(await answer.json());
  } catch (error) {
    if (required) throw error;
    warn(`อ่าน release จาก GitHub ไม่ได้ หน้าเว็บจะแสดงว่ายังไม่มีรุ่น: ${error}`);
    return [];
  }
}

export async function readReleases(file = releasesFile): Promise<Release[]> {
  const text = await readFile(file, "utf8").catch(() => "[]");
  return JSON.parse(text);
}
