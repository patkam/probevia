import type { Locale } from "@probevia/ui/lib/locale";

export const releasesApi =
  "https://api.github.com/repos/patkam/probevia/releases?per_page=30";

export type Asset = {
  name: string;
  url: string;
  size: number;
  sha256?: string;
};

export type Release = {
  version: string;
  date: string;
  url: string;
  preview: boolean;
  notes: Record<Locale, string>;
  assets: Asset[];
};

export type ReleaseFeed = { releases: Release[]; sample: boolean };

type GitHubAsset = {
  name: string;
  browser_download_url: string;
  size: number;
  digest?: string | null;
};

type GitHubRelease = {
  tag_name: string;
  name?: string | null;
  html_url: string;
  published_at?: string | null;
  created_at: string;
  draft: boolean;
  prerelease: boolean;
  body?: string | null;
  assets: GitHubAsset[];
};

export function splitNotes(body: string): Record<Locale, string> {
  const text = body.replace(/\r\n/g, "\n").trim();
  const match = /^#{1,3}\s*English\s*$/im.exec(text);
  if (!match) return { th: text, en: text };
  const th = text.slice(0, match.index).trim();
  const en = text.slice(match.index + match[0].length).trim();
  return { th: th || en, en: en || th };
}

export function toRelease(release: GitHubRelease): Release {
  return {
    version: release.tag_name.replace(/^v/, ""),
    date: (release.published_at ?? release.created_at).slice(0, 10),
    url: release.html_url,
    preview: release.prerelease,
    notes: splitNotes(release.body ?? ""),
    assets: release.assets.map((asset) => ({
      name: asset.name,
      url: asset.browser_download_url,
      size: asset.size,
      sha256: asset.digest?.startsWith("sha256:")
        ? asset.digest.slice("sha256:".length)
        : undefined,
    })),
  };
}

export type LoadOptions = {
  fetch?: typeof fetch;
  token?: string;
  allowSample?: boolean;
  sample?: () => Release[];
};

export async function loadReleases({
  fetch: get = fetch,
  token,
  allowSample = false,
  sample = () => [],
}: LoadOptions = {}): Promise<ReleaseFeed> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await get(releasesApi, { headers });
  if (!response.ok) {
    throw new Error(
      `อ่าน release จาก GitHub ไม่ได้ (HTTP ${response.status}) ตั้ง GITHUB_TOKEN ถ้าโดนจำกัดจำนวนครั้ง`,
    );
  }
  const list = ((await response.json()) as GitHubRelease[])
    .filter((release) => !release.draft)
    .map(toRelease);
  if (list.length === 0 && allowSample) {
    return { releases: sample(), sample: true };
  }
  return { releases: list, sample: false };
}

export type FileKind = "msi" | "exe" | "arm" | "intel";

export type Download = { kind: FileKind; asset: Asset };

export type Downloads = { win: Download[]; mac: Download[] };

export function kindOf(name: string): FileKind | undefined {
  const lower = name.toLowerCase();
  if (lower.endsWith(".msi")) return "msi";
  if (lower.endsWith(".exe")) return "exe";
  if (!lower.endsWith(".dmg")) return undefined;
  if (/aarch64|arm64|apple|universal/.test(lower)) return "arm";
  if (/x64|x86_64|amd64|intel/.test(lower)) return "intel";
  return undefined;
}

const order: FileKind[] = ["msi", "exe", "arm", "intel"];

export function pickDownloads(assets: Asset[]): Downloads {
  const found = new Map<FileKind, Asset>();
  for (const asset of assets) {
    const kind = kindOf(asset.name);
    if (kind && !found.has(kind)) found.set(kind, asset);
  }
  const list = order.flatMap((kind) => {
    const asset = found.get(kind);
    return asset ? [{ kind, asset }] : [];
  });
  return {
    win: list.filter((item) => item.kind === "msi" || item.kind === "exe"),
    mac: list.filter((item) => item.kind === "arm" || item.kind === "intel"),
  };
}

export function latestRelease(releases: Release[]): Release | undefined {
  return releases.find((release) => !release.preview) ?? releases[0];
}

export function formatSize(bytes: number, locale: Locale): string {
  const megabytes = bytes / 1024 / 1024;
  const number = new Intl.NumberFormat(locale === "th" ? "th-TH" : "en-GB", {
    maximumFractionDigits: megabytes < 10 ? 1 : 0,
  }).format(megabytes);
  return `${number} MB`;
}

export function formatDate(iso: string, locale: Locale): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(
    Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1),
  ).toLocaleDateString(locale === "th" ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
