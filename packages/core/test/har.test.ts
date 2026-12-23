import type { Har, HarEntry } from "@probevia/schema";
import { describe, expect, it } from "vitest";
import { cleanHar, summarizeHar } from "../src/har.js";
import { SecretRegistry } from "../src/index.js";

const hidden = "••••";
const start = Date.parse("2026-12-23T08:00:00.000Z");

function entry({
  at = 0,
  request = {},
  response = {},
  ...rest
}: {
  at?: number;
  request?: Partial<HarEntry["request"]>;
  response?: Partial<HarEntry["response"]>;
} & Partial<Omit<HarEntry, "request" | "response">> = {}): HarEntry {
  return {
    startedDateTime: new Date(start + at).toISOString(),
    time: 5,
    timings: { send: 0, wait: 2, receive: 3 },
    request: {
      method: "GET",
      url: "https://shop.example/",
      headers: [],
      cookies: [],
      queryString: [],
      bodySize: 0,
      ...request,
    },
    response: {
      status: 200,
      statusText: "OK",
      headers: [],
      cookies: [],
      content: { size: 2, mimeType: "text/plain", text: "ok" },
      redirectURL: "",
      bodySize: 2,
      ...response,
    },
    ...rest,
  };
}

const har = (...entries: HarEntry[]): Har => ({
  log: { version: "1.2", creator: { name: "a", version: "1" }, entries },
});

function clean(item: HarEntry, secrets = new SecretRegistry()): HarEntry {
  const [result] = cleanHar(har(item), [], secrets).log.entries;
  return result as HarEntry;
}

const post = (mimeType: string, text: string) =>
  clean(entry({ request: { postData: { mimeType, text } } })).request.postData
    ?.text;

describe("steps", () => {
  it("gives each request the step that was running", () => {
    const steps = [
      { number: 1, startedAt: start },
      { number: 3, startedAt: start + 100 },
    ];
    const items = [-5, 0, 99, 100, 500].map((at) => entry({ at }));
    const { entries } = cleanHar(
      har(...items),
      steps,
      new SecretRegistry(),
    ).log;
    expect(entries.map(({ _probeviaStep }) => _probeviaStep)).toEqual([
      undefined,
      1,
      1,
      3,
      3,
    ]);
  });

  it("leaves out pages that Probevia answered itself", () => {
    const cleaned = cleanHar(
      har(entry({ _wasFulfilled: true }), entry()),
      [],
      new SecretRegistry(),
    );
    expect(cleaned.log.entries).toHaveLength(1);
  });
});

describe("secrets", () => {
  it("hides credentials in headers and cookies", () => {
    const headers = [
      { name: "Authorization", value: "Bearer abc" },
      { name: "cookie", value: "sid=1" },
      { name: "X-Api-Key", value: "key" },
      { name: "Accept", value: "*/*" },
    ];
    const cookies = [{ name: "sid", value: "1" }];
    const { request, response } = clean(
      entry({
        request: { headers, cookies },
        response: { headers: [{ name: "Set-Cookie", value: "a=1" }], cookies },
      }),
    );
    expect(request.headers.map(({ value }) => value)).toEqual([
      hidden,
      hidden,
      hidden,
      "*/*",
    ]);
    expect(request.cookies).toEqual([{ name: "sid", value: hidden }]);
    expect(response.headers[0]?.value).toBe(hidden);
    expect(response.cookies).toEqual([{ name: "sid", value: hidden }]);
  });

  it("hides values from .env in every way they can be written", () => {
    const secrets = new SecretRegistry();
    secrets.add("QA_PASSWORD", 'pa"ss & <ก>');
    const { request, response } = clean(
      entry({
        request: {
          url: `https://a.example/?q=${encodeURIComponent('pa"ss & <ก>')}`,
          queryString: [{ name: "q", value: 'pa"ss & <ก>' }],
          postData: {
            mimeType: "application/x-www-form-urlencoded",
            text: `x=${new URLSearchParams({ a: 'pa"ss & <ก>' })}`,
            params: [{ name: "a", value: 'pa"ss & <ก>' }, {}],
          },
        },
        response: {
          redirectURL: `/x?${new URLSearchParams({ b: 'pa"ss & <ก>' })}`,
          content: {
            size: 10,
            mimeType: "text/html",
            text: 'pa&quot;ss &amp; &lt;ก&gt; {"a":"pa\\"ss & <ก>"}',
          },
        },
      }),
      secrets,
    );
    expect(request.url).toBe(`https://a.example/?q=${hidden}`);
    expect(request.queryString[0]?.value).toBe(hidden);
    expect(request.postData).toMatchObject({
      text: `x=a=${hidden}`,
      params: [
        { name: "a", value: hidden },
        { name: "", value: "" },
      ],
    });
    expect(response.redirectURL).toBe(`/x?b=${hidden}`);
    expect(response.content.text).toBe(`${hidden} {"a":"${hidden}"}`);
  });

  it("hides fields named like secrets and keeps the rest as it was", () => {
    expect(
      post("application/x-www-form-urlencoded", "a=1&password=x+y&b"),
    ).toBe(`a=1&password=${hidden}&b`);
    expect(
      post("application/json", '{ "apiKey" : "a\\"b", "pin": 1,"token":12 }'),
    ).toBe(`{ "apiKey" : "${hidden}", "pin": 1,"token":"${hidden}" }`);
    const part = (name: string, value: string) =>
      `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
    expect(
      post(
        "multipart/form-data; boundary=b",
        `${part("password", "x")}${part("a", "1")}--b--`,
      ),
    ).toBe(`${part("password", hidden)}${part("a", "1")}--b--`);
    expect(post("text/plain", "password=x")).toBe("password=x");
    expect(
      clean(entry({ request: { url: "/?%=1&token=a#b" } })).request.url,
    ).toBe(`/?%=1&token=${hidden}#b`);
  });

  it("drops files that hold a secret and hides page titles", () => {
    const secrets = new SecretRegistry();
    secrets.add("A", "pa55word");
    const file = (text: string) => ({
      content: {
        size: 8,
        mimeType: "image/png",
        encoding: "base64",
        text: Buffer.from(text).toString("base64"),
      },
    });
    const withSecret = clean(entry({ response: file("x pa55word") }), secrets)
      .response.content;
    expect(withSecret).toEqual({
      size: 8,
      mimeType: "image/png",
      comment: expect.stringContaining("ค่าลับ"),
    });
    const plain = clean(entry({ response: file("x") }), secrets);
    expect(plain.response.content).toMatchObject({ encoding: "base64" });
    const { log } = har();
    const pages = [{ id: "1", title: "pa55word" }];
    expect(cleanHar({ log: { ...log, pages } }, [], secrets).log.pages).toEqual(
      [{ id: "1", title: hidden }],
    );
  });

  it("hides secrets in web socket messages", () => {
    const message = (data: string) => ({ data, opcode: 1 });
    const { _webSocketMessages } = clean(
      entry({
        _webSocketMessages: [
          message('{"token":"a"}'),
          message("x".repeat(2 ** 20)),
        ],
      }),
    );
    expect(_webSocketMessages).toEqual([message(`{"token":"${hidden}"}`)]);
  });
});

describe("sizes", () => {
  it("keeps only the size of bodies over 1 MB", () => {
    const text = "x".repeat(2 ** 20 + 1);
    const { request, response } = clean(
      entry({
        request: { postData: { mimeType: "text/plain", text } },
        response: {
          content: { size: text.length, mimeType: "text/plain", text },
        },
      }),
    );
    expect(request.postData).toEqual({
      mimeType: "text/plain",
      comment: expect.stringContaining("1 MB"),
    });
    expect(response.content).toEqual({
      size: text.length,
      mimeType: "text/plain",
      comment: expect.stringContaining("1 MB"),
    });
  });

  it("writes times that HAR readers accept", () => {
    const { timings: _, ...untimed } = entry({ time: -1 });
    expect(clean(untimed)).toMatchObject({
      time: 0,
      timings: { send: 0, wait: 0, receive: 0 },
    });
  });

  it("counts requests, failures and bytes", () => {
    const content = { size: -1, mimeType: "x-unknown" };
    const failed = (_failureText?: string) =>
      entry({ response: { status: -1, content, _failureText } });
    expect(
      summarizeHar(
        har(
          entry(),
          entry({ response: { status: 404 } }),
          failed("net::ERR_CONNECTION_REFUSED"),
          failed("net::ERR_ABORTED"),
          failed(),
        ),
      ),
    ).toEqual({ requests: 5, failed: 2, bytes: 4 });
  });
});
