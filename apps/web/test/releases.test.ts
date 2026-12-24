import { describe, expect, it, vi } from "vitest";
import { readFeed, releaseFeed } from "../src/feed";
import { footerLinks, languageLinks, navLinks, pagePath } from "../src/links";
import { messages } from "../src/messages";
import { detectOs } from "../src/os";
import {
  formatDate,
  formatSize,
  kindOf,
  latestRelease,
  loadReleases,
  pickDownloads,
  releasesApi,
  splitNotes,
  toRelease,
} from "../src/releases";
import { sampleReleases } from "../src/sample-releases";

const gitHubRelease = {
  tag_name: "v1.2.0",
  html_url: "https://github.com/patkam/probevia/releases/tag/v1.2.0",
  published_at: "2027-04-01T03:00:00Z",
  created_at: "2027-03-31T03:00:00Z",
  draft: false,
  prerelease: false,
  body: "### มีอะไรใหม่\r\n\r\n- ไทย\r\n\r\n## English\r\n\r\n### New\r\n\r\n- English",
  assets: [
    {
      name: "Probevia_1.2.0_x64_en-US.msi",
      browser_download_url: "https://example.com/a.msi",
      size: 78_000_000,
      digest: "sha256:abc123",
    },
    {
      name: "Probevia_1.2.0_aarch64.dmg",
      browser_download_url: "https://example.com/a.dmg",
      size: 80_000_000,
      digest: null,
    },
  ],
};

function reply(body: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe("release notes", () => {
  it("แยกส่วนภาษาไทยกับ English ที่หัวข้อ English", () => {
    expect(splitNotes(gitHubRelease.body)).toEqual({
      th: "### มีอะไรใหม่\n\n- ไทย",
      en: "### New\n\n- English",
    });
    expect(splitNotes("only one")).toEqual({ th: "only one", en: "only one" });
    expect(splitNotes("## English\n\nhello")).toEqual({
      th: "hello",
      en: "hello",
    });
    expect(splitNotes("สวัสดี\n\n## English")).toEqual({
      th: "สวัสดี",
      en: "สวัสดี",
    });
  });

  it("แปลง release ของ GitHub พร้อม SHA-256", () => {
    const release = toRelease(gitHubRelease);
    expect(release.version).toBe("1.2.0");
    expect(release.date).toBe("2027-04-01");
    expect(release.assets[0]?.sha256).toBe("abc123");
    expect(release.assets[1]?.sha256).toBeUndefined();
    const unpublished = toRelease({
      ...gitHubRelease,
      published_at: null,
      body: null,
    });
    expect(unpublished.date).toBe("2027-03-31");
    expect(unpublished.notes.th).toBe("");
  });
});

describe("loadReleases", () => {
  it("อ่าน release ที่ไม่ใช่ draft และส่ง token ถ้ามี", async () => {
    const get = reply([gitHubRelease, { ...gitHubRelease, draft: true }]);
    const feed = await loadReleases({ fetch: get, token: "t" });
    expect(feed.sample).toBe(false);
    expect(feed.releases).toHaveLength(1);
    const [url, init] = get.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(releasesApi);
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer t",
    );
  });

  it("ใช้ตัวอย่างเฉพาะเมื่อยังไม่มี release และอนุญาต", async () => {
    expect(await loadReleases({ fetch: reply([]) })).toEqual({
      releases: [],
      sample: false,
    });
    const feed = await loadReleases({
      fetch: reply([]),
      allowSample: true,
      sample: sampleReleases,
    });
    expect(feed.sample).toBe(true);
    expect(feed.releases[0]?.version).toBe("1.0.0");
    expect(
      (await loadReleases({ fetch: reply([]), allowSample: true })).releases,
    ).toEqual([]);
  });

  it("บอกสาเหตุเมื่อ GitHub ตอบ error", async () => {
    await expect(loadReleases({ fetch: reply({}, 403) })).rejects.toThrow(
      "HTTP 403",
    );
  });
});

describe("readFeed", () => {
  it("build บน Vercel ต้องอ่าน release ได้จริง", async () => {
    await expect(
      readFeed({ VERCEL: "1", NODE_ENV: "production" }, reply({}, 500)),
    ).rejects.toThrow();
  });

  it("build ที่อื่นแค่เตือนเมื่ออ่านไม่ได้", async () => {
    const warn = vi.fn();
    const empty = await readFeed(
      { NODE_ENV: "production" },
      reply({}, 500),
      warn,
    );
    expect(empty).toEqual({ releases: [], sample: false });
    expect(warn).toHaveBeenCalled();
    const sample = await readFeed(
      { NODE_ENV: "development" },
      vi.fn(async () => {
        throw "offline";
      }),
      warn,
    );
    expect(sample.sample).toBe(true);
    expect(warn).toHaveBeenLastCalledWith("offline");
  });

  it("เลือกใช้ตัวอย่างด้วย PROBEVIA_SAMPLE_RELEASES", async () => {
    expect(
      (
        await readFeed(
          { NODE_ENV: "production", PROBEVIA_SAMPLE_RELEASES: "1" },
          reply([]),
        )
      ).sample,
    ).toBe(true);
    expect(
      (
        await readFeed(
          { NODE_ENV: "development", PROBEVIA_SAMPLE_RELEASES: "0" },
          reply([]),
        )
      ).sample,
    ).toBe(false);
  });

  it("อ่าน release ครั้งเดียวต่อการ build", async () => {
    const get = reply([gitHubRelease]);
    vi.stubGlobal("fetch", get);
    const first = await releaseFeed();
    expect(await releaseFeed()).toBe(first);
    expect(get).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe("downloads", () => {
  it("จัดไฟล์ตามระบบและสถาปัตยกรรม", () => {
    expect(kindOf("a.MSI")).toBe("msi");
    expect(kindOf("Probevia_x64-setup.exe")).toBe("exe");
    expect(kindOf("Probevia_aarch64.dmg")).toBe("arm");
    expect(kindOf("Probevia_x64.dmg")).toBe("intel");
    expect(kindOf("Probevia.dmg")).toBeUndefined();
    expect(kindOf("notes.txt")).toBeUndefined();
    const assets = sampleReleases()[0]?.assets ?? [];
    const picked = pickDownloads([...assets, ...assets]);
    expect(picked.win.map((item) => item.kind)).toEqual(["msi", "exe"]);
    expect(picked.mac.map((item) => item.kind)).toEqual(["arm", "intel"]);
  });

  it("เลือกรุ่นล่าสุดที่ไม่ใช่รุ่นทดลอง", () => {
    const [stable, older] = sampleReleases();
    if (!stable || !older) throw new Error("ไม่มีตัวอย่าง");
    const preview = { ...stable, version: "1.1.0-beta.1", preview: true };
    expect(latestRelease([preview, stable])?.version).toBe("1.0.0");
    expect(latestRelease([preview])?.version).toBe("1.1.0-beta.1");
    expect(latestRelease([])).toBeUndefined();
  });

  it("แสดงขนาดและวันที่ตามภาษา", () => {
    expect(formatSize(78_300_000, "en")).toBe("75 MB");
    expect(formatSize(5_000_000, "th")).toBe("4.8 MB");
    expect(formatDate("2027-03-02", "en")).toBe("2 March 2027");
    expect(formatDate("2027-03-02", "th")).toContain("มีนาคม");
    expect(formatDate("bad", "en")).toBe("Invalid Date");
  });
});

describe("os and links", () => {
  it("รู้ว่าเป็น Mac จาก platform หรือ user agent", () => {
    expect(detectOs({ platform: "MacIntel" })).toBe("mac");
    expect(detectOs({ userAgentData: { platform: "macOS" } })).toBe("mac");
    expect(detectOs({ userAgent: "Windows NT 10.0" })).toBe("win");
    expect(detectOs({})).toBe("win");
  });

  it("สร้างลิงก์ของทุกหน้าและภาษา", () => {
    expect(pagePath("en", "home")).toBe("/en/");
    expect(navLinks("th").docs).toMatch(/\/th\/$/);
    expect(languageLinks("download")).toEqual({
      th: "/th/download/",
      en: "/en/download/",
    });
    expect(footerLinks("en").quickStart).toMatch(/\/en\/quick-start\/$/);
  });

  it("ข้อความของเว็บมีครบทั้งสองภาษา", () => {
    const shape = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(shape)
        : typeof value === "object" && value
          ? Object.fromEntries(
              Object.entries(value).map(([key, inner]) => [key, shape(inner)]),
            )
          : typeof value;
    expect(shape(messages.en)).toEqual(shape(messages.th));
  });
});
