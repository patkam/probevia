import { describe, expect, it } from "vitest";
import {
  defaultAllowlist,
  isAllowedUrl,
  loadProject,
  refusalFor,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

describe("isAllowedUrl", () => {
  it.each([
    ["https://shop.example.com/cart", ["shop.example.com"], true],
    ["https://SHOP.example.com:8443/", ["shop.example.com"], true],
    ["https://evil-shop.example.com/", ["shop.example.com"], false],
    ["https://shop.example.com.evil.com/", ["shop.example.com"], false],
    ["https://shop.example.com@evil.com/", ["shop.example.com"], false],
    ["https://a.b.staging.example.com/", ["*.staging.example.com"], true],
    ["https://staging.example.com/", ["*.staging.example.com"], false],
    ["https://badstaging.example.com/", ["*.staging.example.com"], false],
    ["http://localhost:3000/", ["localhost:3000"], true],
    ["http://localhost:5432/", ["localhost:3000"], false],
    ["https://shop.example.com/", ["shop.example.com:443"], true],
    ["http://shop.example.com/", ["shop.example.com:443"], false],
    ["https://ร้าน.ไทย/", ["ร้าน.ไทย"], true],
    ["http://[::1]:8080/", ["[::1]:8080"], true],
    ["about:blank", [], true],
    ["file:///etc/passwd", ["shop.example.com"], false],
    ["javascript:alert(1)", ["shop.example.com"], false],
    ["/cart", ["shop.example.com"], false],
    ["https://shop.example.com/", ["bad host"], false],
  ])("%s with %j is %s", (url, allowlist, allowed) => {
    expect(isAllowedUrl(url, allowlist)).toBe(allowed);
  });
});

it("tells how to allow a refused site", () => {
  expect(refusalFor("https://a.com/x", ["b.com"])).toBe(
    'ไม่อนุญาตให้เปิด a.com โดเมนที่อนุญาตคือ b.com ถ้าต้องการใช้เว็บนี้ ให้เจ้าของ project เพิ่ม "a.com" ใน mcp.allowlist ของ probevia.config.yaml',
  );
  expect(refusalFor("https://a.com/", [])).toContain("ยังไม่มี");
  expect(refusalFor("https://b.com/", ["b.com"])).toBeUndefined();
  expect(refusalFor("nowhere", [])).toContain("http://");
});

it("allows the hosts of the targets unless the config lists others", async () => {
  expect(
    defaultAllowlist({
      a: { baseUrl: "https://a.com/x" },
      b: { baseUrl: "https://a.com/y" },
      c: { baseUrl: "not a url" },
    }),
  ).toEqual(["a.com"]);
  const base = `version: 1
name: shop
targets: { web: { baseUrl: "https://a.com" } }
environments:
  dev: { targets: { web: { baseUrl: "http://localhost:3000" } } }
`;
  const dir = await project({ "probevia.config.yaml": base });
  expect((await loadProject({ cwd: dir })).config.allowlist).toEqual([
    "localhost:3000",
  ]);
  await project(
    { "probevia.config.yaml": `${base}mcp: { allowlist: [] }\n` },
    dir,
  );
  expect((await loadProject({ cwd: dir })).config.allowlist).toEqual([]);
  await project(
    {
      "probevia.config.yaml": `${base}mcp: { allowlist: ["https://a.com"] }\n`,
    },
    dir,
  );
  const [problem] = await failure(() => loadProject({ cwd: dir }));
  expect(problem?.message).toContain("ต้องเป็นโดเมน");
});
