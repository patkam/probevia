// @vitest-environment jsdom
import { harFileName } from "@probevia/core/file-names";
import type { Har, HarEntry, StepReport } from "@probevia/schema";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/ui/app.js";
import { copyText } from "../src/ui/copy-button.js";
import { formatSize, formatVideoTime } from "../src/ui/format.js";
import i18n from "../src/ui/i18n.js";
import {
  type ReportSource,
  ReportSourceContext,
} from "../src/ui/report-files.js";
import {
  rawQuery,
  readable,
  shortUrl,
  toCurl,
  typeOf,
} from "../src/ui/request-text.js";
import { type ReportControls, TestDetails } from "../src/ui/test-details.js";
import { failedTest, results, step, test } from "./sample.js";

const button = (name: RegExp | string) => screen.getByRole("button", { name });
const open = (name: string) => userEvent.click(button(name));

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(288);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(600);
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  document.head.replaceChildren();
  await i18n.changeLanguage("th");
});

describe("video", () => {
  const filmed = test({
    video: { path: "assets/01-a #1/video.mp4" },
    steps: [
      step("goto /", { videoTimeMs: 40 }),
      step("click #a", { videoTimeMs: 61_250 }),
      step("press Enter", { status: "skipped" }),
    ],
  });
  const player = () => screen.getByLabelText("Video", { selector: "video" });

  it("jumps to the step that is picked", async () => {
    const seek = vi.spyOn(HTMLMediaElement.prototype, "currentTime", "set");
    render(<App results={results([filmed])} />);
    expect(player().getAttribute("src")).toBe("assets/01-a%20%231/video.mp4");
    await userEvent.click(button(/2\. click #a\s*1:01\.25/));
    expect(seek).toHaveBeenLastCalledWith(61.25);
    fireEvent.loadedMetadata(player());
    expect(seek).toHaveBeenCalledTimes(3);
    await userEvent.click(button(/3\. press/));
    expect(seek).toHaveBeenCalledTimes(3);
    expect(screen.getByText(/ไม่มีใน video/)).toBeTruthy();
  });

  it("says when the file is gone", () => {
    render(<App results={results([filmed])} />);
    fireEvent.error(player());
    expect(
      screen.getByText(/เล่น assets\/01-a #1\/video.mp4 ไม่ได้/),
    ).toBeTruthy();
  });

  it("explains why there is no video", async () => {
    const { capture } = results([]);
    const reasonFor = async (
      extra: Parameters<typeof test>[0],
      mode = capture.video,
    ) => {
      cleanup();
      const item = test(extra);
      render(
        <App
          results={results([item], { capture: { ...capture, video: mode } })}
        />,
      );
      await open("Video");
      return document.body.textContent;
    };
    expect(await reasonFor({})).toContain("เพราะ test นี้ผ่าน");
    expect(await reasonFor({}, "off")).toContain("เป็น off");
    expect(await reasonFor({ status: "failed" })).toContain(
      "ไม่มี video ของ test นี้",
    );
    expect(await reasonFor({ videoError: "no ffmpeg" })).toContain(
      "บันทึก video ไม่ได้: no ffmpeg",
    );
    const asWebm = { video: { path: "a.webm" }, videoError: "เก็บเป็น WebM" };
    expect(await reasonFor(asWebm)).toContain("เก็บเป็น WebM");
  });
});

describe("downloads", () => {
  const shot = (path: string) => ({ name: path, path, automatic: false });
  const links = () =>
    screen
      .queryAllByRole("link", { name: /ดาวน์โหลด/ })
      .map((link) => link.getAttribute("download"));

  it("offers the picture that is shown, and the video only when there is one", async () => {
    const filmed = test({
      video: { path: "assets/v.mp4" },
      steps: [
        step("goto /", { screenshots: [shot("a.png")] }),
        step("press Enter"),
        step("screenshot", { screenshots: [shot("b.png"), shot("c.png")] }),
      ],
    });
    render(<App results={results([filmed])} />);
    expect(links()).toEqual([
      "search-run.mp4",
      "search-run-step-3.png",
      "search-run-step-3-2.png",
    ]);
    expect(screen.getByText(/3 ภาพ · video –/)).toBeTruthy();
    const [probe] = document.querySelectorAll("video");
    Object.defineProperty(probe, "duration", { value: 75.4 });
    fireEvent.loadedMetadata(probe as HTMLVideoElement);
    expect(screen.getByText(/3 ภาพ · video 1:15/)).toBeTruthy();
    await userEvent.click(button(/1\. goto/));
    expect(links()).toEqual(["search-run-step-1.png", "search-run.mp4"]);
    await userEvent.click(button(/2\. press/));
    expect(links()).toEqual(["search-run.mp4"]);
    cleanup();
    render(<App results={results([test({ steps: [step("goto /")] })])} />);
    expect(links()).toEqual([]);
    expect(screen.queryByText(/ภาพ ·/)).toBeNull();
  });
});

describe("a downloaded picture", () => {
  const pictured = test({
    steps: [
      step("goto /", {
        screenshots: [{ name: "a", path: "assets/ก.png", automatic: true }],
      }),
    ],
  });
  const saved: { name: string; url: string }[] = [];
  const contents: Blob[] = [];
  const revoked: string[] = [];

  beforeEach(() => {
    saved.length = 0;
    contents.length = 0;
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        contents.push(blob);
        return "blob:1";
      },
      revokeObjectURL: (url: string) => revoked.push(url),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ name: this.download, url: this.getAttribute("href") ?? "" });
    });
  });

  const answer = async (content?: string) => {
    fireEvent.click(screen.getByRole("link", { name: "ดาวน์โหลดภาพนี้" }));
    const script = document.head.querySelector("script");
    if (!script) throw new Error("expected a script");
    expect(decodeURIComponent(script.src)).toMatch(/assets\/ก\.png\.js$/);
    if (content !== undefined) {
      vi.spyOn(document, "currentScript", "get").mockReturnValue(script);
      const globals = globalThis as never as Record<
        string,
        (content: string) => void
      >;
      globals.__probeviaMedia?.(content);
    }
    fireEvent(script, new Event(content === undefined ? "error" : "load"));
    await vi.waitFor(() => expect(saved).toHaveLength(1));
  };

  it("comes from the copy next to it, or straight from the file", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<App results={results([pictured])} />);
    await answer(btoa("\x89PNG\xff"));
    expect(saved).toEqual([{ name: "search-run-step-1.png", url: "blob:1" }]);
    expect(contents[0]?.size).toBe(5);
    vi.advanceTimersByTime(10_000);
    expect(revoked).toEqual(["blob:1"]);
    vi.useRealTimers();
    saved.length = 0;
    await answer();
    expect(saved).toEqual([
      { name: "search-run-step-1.png", url: "assets/%E0%B8%81.png" },
    ]);
  });
});

const request = (
  url: string,
  status: number,
  extra: Partial<HarEntry> = {},
): HarEntry => ({
  startedDateTime: "2026-12-23T07:10:23.456Z",
  time: 12,
  request: {
    method: "GET",
    url: `https://shop.example${url}`,
    headers: [{ name: "Accept", value: "*/*" }],
    cookies: [],
    queryString: [],
    bodySize: 0,
  },
  response: {
    status,
    statusText: "",
    headers: [{ name: "Content-Type", value: "text/html" }],
    cookies: [],
    content: { size: 5, mimeType: "text/html; charset=utf-8", text: "<p>ก" },
    redirectURL: "",
    bodySize: 5,
  },
  _resourceType: "document",
  _probeviaStep: 1,
  ...extra,
});

const save = request("/api/save?q=%E0%B8%81&x=1", 500, {
  _resourceType: "fetch",
  _probeviaStep: 2,
});
save.request.method = "POST";
save.request.queryString = [
  { name: "q", value: "ก" },
  { name: "x", value: "1" },
];
save.request.postData = { mimeType: "application/json", text: '{"a":"ข"}' };
save.response.content = {
  size: 30,
  mimeType: "application/json",
  text: '{"error":"\\u0e01","ids":[12345678901234567890,{}],"none":[]}',
};
const picture = request("/a.png", 200, { _resourceType: "image" });
picture.response.content = {
  size: 2048,
  mimeType: "image/png",
  encoding: "base64",
  text: "AAAA",
};
const refused = request("/gone", -1, { _resourceType: "fetch" });
refused.response._failureText = "net::ERR_CONNECTION_REFUSED";
refused.response.content = { size: -1, mimeType: "x-unknown" };
const cancelled = request("/late", -1, { _probeviaStep: undefined });
cancelled.response._failureText = "net::ERR_ABORTED";

const harOf = (entries: HarEntry[]): Har => ({
  log: { version: "1.2", creator: { name: "a", version: "1" }, entries },
});

const withNetwork = {
  ...failedTest,
  network: {
    har: "assets/a/network.har",
    script: "assets/a/network.js",
    requests: 5,
    failed: 2,
    bytes: 1,
  },
};

function answerScript(har: Har | undefined) {
  const script = document.head.querySelector("script");
  if (!script) throw new Error("expected a script");
  expect(script.getAttribute("src")).toBe("assets/a/network.js");
  if (har) {
    vi.spyOn(document, "currentScript", "get").mockReturnValue(script);
    (
      globalThis as never as Record<string, (har: Har) => void>
    ).__probeviaNetwork?.(har);
  }
  fireEvent(script, new Event(har ? "load" : "error"));
}

async function openNetwork(entries: HarEntry[]) {
  render(<App results={results([withNetwork])} />);
  await open("Network");
  answerScript(harOf(entries));
  await screen.findByRole("list", { name: "รายการ request" });
}

const rows = () =>
  screen.queryAllByRole("button", { name: /^(GET|POST)/ }).map((row) => ({
    text: row.textContent,
    current: row.getAttribute("aria-current") === "true",
  }));

describe("network", () => {
  const all = [request("/", 200), picture, save, refused, cancelled];

  it("opens on the request that failed in the failed step", async () => {
    await openNetwork(all);
    expect(rows()).toEqual([
      { text: "GET/200document5 B12 ms1", current: false },
      { text: "GET/a.png200image2.0 KB12 ms1", current: false },
      { text: "POST/api/save?q=ก&x=1500fetch30 B12 ms2", current: true },
      { text: "GET/goneล้มเหลวfetch–12 ms1", current: false },
      { text: "GET/lateยกเลิกdocument5 B12 ms–", current: false },
    ]);
    expect(screen.getByText("request นี้เกิดใน step ที่พัง")).toBeTruthy();
    expect(screen.getByText(/5 จาก 5 request/)).toBeTruthy();
    expect(screen.getByText(/ไฟล์ HAR อาจมีข้อมูล/)).toBeTruthy();
  });

  it("shows headers, request and response, also with the keyboard", async () => {
    await openNetwork(all);
    expect(screen.getByText("Content-Type")).toBeTruthy();
    screen.getByRole("tab", { name: "Header" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement?.textContent).toBe("Request");
    expect(screen.getByText('{ "a": "ข" }')).toBeTruthy();
    await userEvent.keyboard("a{ArrowRight}");
    expect(screen.getByRole("tabpanel").querySelector("pre")?.textContent).toBe(
      '{\n  "error": "ก",\n  "ids": [\n    12345678901234567890,\n    {}\n  ],\n  "none": []\n}',
    );
    await userEvent.click(button(/a\.png/));
    expect(
      screen.getByText(/ไม่ใช่ข้อความ \(image\/png\) ขนาด 2.0 KB/),
    ).toBeTruthy();
    await userEvent.click(button(/gone/));
    expect(screen.getByText("net::ERR_CONNECTION_REFUSED")).toBeTruthy();
    expect(screen.getByRole("tabpanel").textContent).toContain("ไม่มี");
    await userEvent.click(screen.getByRole("tab", { name: "Request" }));
    expect(screen.getByRole("tabpanel").textContent).toContain("ไม่มี");
  });

  it("filters by URL, status and type", async () => {
    await openNetwork(all);
    const search = screen.getByRole("searchbox");
    await userEvent.type(search, "SAVE?Q=ก");
    expect(rows()).toHaveLength(1);
    await userEvent.clear(search);
    await userEvent.selectOptions(screen.getByLabelText("Status"), "2xx");
    expect(rows()).toHaveLength(2);
    expect(screen.queryByRole("tablist")).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("ชนิด"), "fetch");
    expect(screen.getByText(/ไม่มี request ที่ตรง/)).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(rows().map(({ text }) => text)).toEqual([
      "GET/goneล้มเหลวfetch–12 ms1",
    ]);
  });

  it("draws only the rows in view", async () => {
    await openNetwork(
      Array.from({ length: 2000 }, (_, index) => request(`/${index}`, 200)),
    );
    expect(rows().length).toBeGreaterThan(10);
    expect(rows().length).toBeLessThan(60);
    expect(screen.getByText(/2000 จาก 2000 request/)).toBeTruthy();
  });

  it("cuts long bodies on the screen", async () => {
    const long = request("/", 200);
    long.response.content.text = "x".repeat(100_001);
    await openNetwork([long]);
    await userEvent.click(screen.getByRole("tab", { name: "Response" }));
    expect(screen.getByText(/100,000 ตัวอักษรแรก/)).toBeTruthy();
  });

  it("copies the text as it was sent", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await openNetwork(all);
    await user.click(screen.getByRole("tab", { name: "Request" }));
    await user.click(button("คัดลอก query"));
    expect(await navigator.clipboard.readText()).toBe("q=%E0%B8%81&x=1");
    await user.click(button("คัดลอก body"));
    expect(await navigator.clipboard.readText()).toBe('{"a":"ข"}');
    expect(screen.getAllByRole("button", { name: "คัดลอกแล้ว" })).toHaveLength(2);
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(screen.queryByRole("button", { name: "คัดลอกแล้ว" })).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Response" }));
    await user.click(button("คัดลอก body"));
    expect(await navigator.clipboard.readText()).toBe(
      save.response.content.text,
    );
    vi.useRealTimers();
  });

  it("copies without the clipboard API too", async () => {
    vi.stubGlobal("navigator", {});
    let copied = "";
    document.execCommand = () => {
      copied = (document.activeElement as HTMLTextAreaElement).value;
      return true;
    };
    expect(await copyText("ก")).toBe(true);
    expect(copied).toBe("ก");
    document.execCommand = () => false;
    expect(await copyText("ก")).toBe(false);
    vi.unstubAllGlobals();
  });

  it("explains missing data", async () => {
    render(<App results={results([withNetwork])} />);
    await open("Network");
    expect(screen.getByText("กำลังโหลด")).toBeTruthy();
    answerScript(undefined);
    expect(
      await screen.findByText(/ไม่พบไฟล์ assets\/a\/network.js/),
    ).toBeTruthy();
    cleanup();
    render(<App results={results([test({ networkError: "closed" })])} />);
    await open("Network");
    expect(screen.getByText("บันทึก network ไม่ได้: closed")).toBeTruthy();
    cleanup();
    render(<App results={results([test()])} />);
    await open("Network");
    expect(screen.getByText("ไม่มีข้อมูล network ของ test นี้")).toBeTruthy();
    cleanup();
    const capture = { ...results([]).capture, network: false, storage: false };
    render(<App results={results([test()], { capture })} />);
    await open("Network");
    expect(screen.getByText(/ตั้ง network เป็น false/)).toBeTruthy();
    await open("Storage");
    expect(screen.getByText(/ตั้ง storage เป็น false/)).toBeTruthy();
  });
});

describe("storage", () => {
  const origin = "https://shop.example";
  const at = (
    changes: NonNullable<StepReport["storage"]>["changes"],
    site = origin,
  ): Partial<StepReport> => ({ storage: { origin: site, changes } });
  const local = { type: "localStorage" as const, key: "cart_id" };
  const steps = [
    step("wait", {}),
    step("goto /", at([{ ...local, change: "added", value: "1" }])),
    step(
      "click #a",
      at([
        { ...local, change: "changed", value: "2" },
        {
          type: "cookie",
          key: "sid",
          scope: "shop.example/",
          httpOnly: true,
          change: "added",
          value: "a8f3…e21",
        },
      ]),
    ),
    step("goto other", at([], "https://other.example")),
    step("goto back", at([{ ...local, change: "removed" }])),
    step("press Enter", { status: "skipped" }),
  ];
  const group = (name: string) =>
    screen.getByRole("region", { name }).textContent;

  it("shows the values after the picked step, and what is new", async () => {
    render(<App results={results([test({ steps })])} />);
    await open("Storage");
    expect(screen.getByText(/ยังไม่ได้เปิดเว็บ/)).toBeTruthy();
    await userEvent.click(button(/2\. goto/));
    expect(group("localStorage")).toBe(
      "localStorage1 ค่าcart_id1ใหม่ใน step นี้คัดลอก",
    );
    expect(group("Cookies")).toBe("Cookies0 ค่ายังไม่มีค่า");
    await userEvent.click(button(/3\. click/));
    expect(group("localStorage")).toContain("2เปลี่ยนใน step นี้");
    expect(group("Cookies")).toContain("a8f3…e21shop.example/ · HttpOnlyใหม่");
    await userEvent.click(button(/4\. goto/));
    expect(screen.getByText("https://other.example")).toBeTruthy();
    expect(group("localStorage")).toContain("0 ค่า");
    await userEvent.click(button(/5\. goto/));
    expect(group("localStorage")).toBe(
      "localStorage0 ค่าcart_id2ถูกลบใน step นี้คัดลอก",
    );
    expect(group("Cookies")).toBe(
      "Cookies1 ค่าsida8f3…e21shop.example/ · HttpOnlyคัดลอก",
    );
    await userEvent.click(button(/6\. press/));
    expect(screen.getByText(/ไม่ได้อ่านค่าหลัง step 6/)).toBeTruthy();
    expect(group("localStorage")).toBe("localStorage0 ค่ายังไม่มีค่า");
  });

  it("expands a long value, and copies all of it", async () => {
    const value = "x".repeat(200);
    const long = step(
      "goto /",
      at([
        { ...local, change: "added", value },
        { ...local, key: "token", change: "added", value: "••••" },
        { ...local, key: "none", change: "added", value: "" },
      ]),
    );
    const user = userEvent.setup();
    render(<App results={results([test({ steps: [long] })])} />);
    await user.click(button("Storage"));
    expect(group("localStorage")).not.toContain(value);
    await user.click(button("ดูค่าทั้งหมด"));
    expect(group("localStorage")).toContain(value);
    await user.click(button("คัดลอกค่าของ cart_id"));
    expect(await navigator.clipboard.readText()).toBe(value);
    expect(screen.getAllByRole("button", { name: /^คัดลอก/ })).toHaveLength(1);
    await user.click(button("ย่อ"));
    expect(group("localStorage")).not.toContain(value);
  });
});

function NamedButton({ name }: { name: string }) {
  return <button type="button">{name}</button>;
}

describe("inside another app", () => {
  it("takes files and step texts from that app", async () => {
    const openFile = vi.fn();
    const saveHar = vi.fn();
    const source: ReportSource = {
      urlOf: (path) => `http://127.0.0.1:1/${path}`,
      openFile,
      loadHar: async () => undefined,
      saveHar,
      stepText: ({ line }) => `step on line ${line}`,
      DownloadButton: NamedButton,
      mediaActions: () => "more",
    };
    const show = vi.fn((_controls: ReportControls) => <p>{"outcome"}</p>);
    render(
      <ReportSourceContext value={source}>
        <TestDetails
          test={failedTest}
          capture={results([]).capture}
          headless
          outcome={show}
          footer="footer"
        />
      </ReportSourceContext>,
    );
    expect(screen.queryByRole("heading", { name: "ตะกร้า" })).toBeNull();
    expect(screen.getByText("outcome")).toBeTruthy();
    expect(screen.getByText("footer")).toBeTruthy();
    expect(button(/2\. step on line 4/)).toBeTruthy();
    expect(button("cart-run-step-2.png").parentElement?.textContent).toContain(
      "more",
    );
    const [shot] = failedTest.steps[1]?.screenshots ?? [];
    expect(screen.getByRole("img").getAttribute("src")).toBe(
      `http://127.0.0.1:1/${shot?.path}`,
    );
    await userEvent.click(screen.getByRole("link"));
    expect(openFile).toHaveBeenCalledWith(shot?.path);
    act(() => {
      show.mock.calls[0]?.[0].select(0);
      show.mock.calls[0]?.[0].show("storage");
    });
    expect(screen.getByText(/ยังไม่ได้เปิดเว็บ/)).toBeTruthy();
  });

  it("says when a run was stopped", () => {
    const stopped = test({ status: "failed", stopped: true });
    render(<App results={results([stopped])} />);
    expect(screen.getByText("หยุด run ก่อนจบ")).toBeTruthy();
  });
});

describe("texts", () => {
  it("formats sizes and video times", () => {
    expect([-1, 12, 2048, 3 * 2 ** 20].map(formatSize)).toEqual([
      "–",
      "12 B",
      "2.0 KB",
      "3.0 MB",
    ]);
    expect([0, 1259, 59_999, 600_000].map(formatVideoTime)).toEqual([
      "0:00.00",
      "0:01.25",
      "0:59.99",
      "10:00.00",
    ]);
  });

  it("reads URLs, bodies and types", () => {
    expect(rawQuery("https://a.example/?a=1#b?c")).toBe("a=1");
    expect(rawQuery("https://a.example/#b?c")).toBe("");
    expect(shortUrl("••••/a")).toBe("••••/a");
    expect(readable("a b")).toBe("a b");
    const { _resourceType: _, ...untyped } = request("/", 200);
    expect(typeOf(untyped)).toBe("text/html");
  });

  it("writes cURL commands that a shell can run", () => {
    const { request: sent } = save;
    const headers = [
      { name: ":path", value: "/" },
      { name: "Host", value: "a" },
      { name: "X-Name", value: "it's" },
    ];
    expect(toCurl({ ...sent, headers })).toBe(
      `curl 'https://shop.example/api/save?q=%E0%B8%81&x=1' \\\n  -H 'X-Name: it'\\''s' \\\n  --data-raw '{"a":"ข"}' \\\n  --compressed`,
    );
    const { postData: _, ...empty } = sent;
    expect(toCurl({ ...empty, method: "DELETE" })).toContain("-X 'DELETE'");
  });

  it("names the HAR after the test file and the day", () => {
    expect(harFileName(test())).toBe("search-run-2026-12-23.har");
  });
});

describe("mocks", () => {
  const request = { method: "POST", url: "https://api.example.com/login" };

  it("shows which mock answered each request", async () => {
    const mocked = test({
      mockvia: {
        applied: [{ preset: "ระบบล่ม" }, { route: "post-login", response: "x" }],
        requests: [
          {
            ...request,
            mock: "post-login",
            by: "matcher",
            matcher: "right-password",
            response: "ok-200",
            status: 200,
            durationMs: 12,
            stale: true,
          },
          { ...request, by: "none" },
        ],
      },
    });
    render(<App results={results([mocked])} />);
    await open("Mock");
    expect(screen.getByText("preset ระบบล่ม")).toBeTruthy();
    expect(screen.getByText("post-login ตอบ x")).toBeTruthy();
    const [, first, second] = screen.getAllByRole("row");
    expect(first?.textContent).toContain("matcher right-password");
    expect(first?.textContent).toContain("ไม่ตรงกับ API จริงแล้ว");
    expect(second?.textContent).toContain("ไม่มี mock ที่ตรง");
  });

  it("has the view only for tests that use Mockvia", async () => {
    render(<App results={results([test()])} />);
    expect(screen.queryByRole("button", { name: "Mock" })).toBeNull();
    cleanup();
    const quiet = test({ mockvia: { applied: [], requests: [] } });
    render(<App results={results([quiet])} />);
    await open("Mock");
    expect(screen.getByText(/ไม่มี request ที่ตรง/)).toBeTruthy();
  });

  it("shows how much of the mocks the run used", () => {
    const login = { mock: "post-login", method: "POST", url: "/login" };
    const coverage = {
      used: 1,
      total: 3,
      partial: true as const,
      mocks: [
        {
          ...login,
          wires: [
            { matcher: "right", response: "ok-200", status: 200, count: 2 },
            { matcher: "wrong", response: "no-401", status: 401, count: 0 },
            { response: "gone", count: 0 },
          ],
          overrides: [{ response: "error-500", status: 500, count: 1 }],
        },
        { mock: "a", method: "GET", url: "/a", wires: [], overrides: [] },
      ],
    };
    const mockvia = { project: "shop-demo", coverage };
    render(<App results={results([test()], { mockvia })} />);
    expect(screen.getByText("Mock coverage 33% (ใช้ 1 จาก 3 ทาง)")).toBeTruthy();
    expect(screen.getByText(/นับเฉพาะ test ที่ run รอบนี้/)).toBeTruthy();
    expect(screen.getByText("error-500 (ไม่นับ)")).toBeTruthy();
    expect(
      screen.getByText("ยังไม่มี test ที่ได้ 401 จาก POST /login (matcher wrong)"),
    ).toBeTruthy();
    expect(
      screen.getByText("ยังไม่มี test ที่ได้ gone จาก POST /login (default)"),
    ).toBeTruthy();
    expect(screen.getByText("100% (0/0)")).toBeTruthy();
  });
});
