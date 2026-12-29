import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  type FakeMockvia,
  startMockvia,
} from "../../core/test/fake-mockvia.js";
import { teamServer, token } from "../../core/test/team-server.js";
import { type Connection, connect, removeFolder } from "./helpers.js";

let dir: string;
let mockvia: FakeMockvia;
let ai: Connection;

const configure = (extra: string) =>
  writeFile(
    join(dir, "probevia.config.yaml"),
    `version: 1\nname: shop\n${extra}`,
  );

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "probevia-mcp-"));
  mockvia = await startMockvia();
  await configure(`mockvia: { url: "${mockvia.url}" }\n`);
  ai = await connect({ project: dir });
});

afterEach(async () => {
  await ai.close();
  await mockvia.close();
  await removeFolder(dir);
});

const read = async (name: string, input?: object) =>
  JSON.parse((await ai.call(name, input)).text);

it("lists what the AI can choose from", async () => {
  mockvia.overrides.set("get-cart", "empty");
  const listed = await read("mockvia_list_routes");
  expect(listed).toMatchObject({
    routes: [
      {
        route: "post-login",
        default: "unauthorized-401",
        responses: [
          { response: "ok-200", status: 200, label: { en: "Signed in" } },
          { response: "unauthorized-401", status: 401 },
          { response: "error-500" },
        ],
        matchers: [{ matcher: "right-password", response: "ok-200" }],
      },
      { route: "get-cart", override: "empty", matchers: [] },
    ],
    presets: [{ name: "down" }],
    activePreset: null,
  });
});

it("sets a response or a preset, and takes it back", async () => {
  const mock = { route: "get-cart", response: "empty" };
  expect(await ai.call("mockvia_override", mock)).toMatchObject({ ok: true });
  expect(await ai.call("mockvia_apply_preset", { preset: "down" })).toEqual({
    ok: true,
    text: expect.stringContaining("mockvia_reset"),
  });
  expect(Object.fromEntries(mockvia.overrides)).toEqual({
    "get-cart": "empty",
    "post-login": "error-500",
  });
  expect((await read("mockvia_list_routes")).activePreset).toBe("down");
  expect(await ai.call("mockvia_reset")).toMatchObject({ ok: true });
  expect(mockvia.overrides.size).toBe(0);
});

it("refuses names that Mockvia does not have", async () => {
  const wrong = await ai.call("mockvia_apply_preset", { preset: "dwn" });
  expect(wrong).toEqual({
    ok: false,
    text: expect.stringContaining('หมายถึง "down" ใช่ไหม'),
  });
  expect(mockvia.calls.some((call) => call.startsWith("PUT"))).toBe(false);
});

it("explains which response a request would get", async () => {
  const wrong = { username: "demo", password: "x" };
  expect(
    await read("mockvia_match", { method: "post", url: "/login", body: wrong }),
  ).toEqual({
    outcome: "default",
    route: "post-login",
    response: "unauthorized-401",
    notMatched: [
      { matcher: "right-password", mismatches: ["body password differs"] },
    ],
  });
  expect(
    await read("mockvia_match", {
      method: "POST",
      url: "https://api.example.com/login?a=1",
      query: { b: 2 },
      body: '{"username":"demo","password":"1234"}',
    }),
  ).toMatchObject({ matcher: "right-password", response: "ok-200" });
  expect(mockvia.calls.at(-1)).toContain("/login?a=1&b=2");
  expect(await read("mockvia_match", { method: "GET", url: "/x" })).toEqual({
    outcome: "no-mock",
  });
  const bad = await ai.call("mockvia_match", { method: "GET", url: "http://" });
  expect(bad.ok).toBe(false);
});

it("says how to turn Mockvia on", async () => {
  await configure("");
  const { ok, text } = await ai.call("mockvia_list_routes");
  expect(ok).toBe(false);
  expect(text).toContain("ยังไม่ได้ใช้ Mockvia");
});

it("keeps what the AI sets on a deployed Mockvia in one session", async () => {
  const team = await teamServer();
  await writeFile(join(dir, ".env"), `MOCKVIA_TOKEN=${token}\n`);
  await configure(
    `mockvia: { url: "${team.url}", token: "\${env.MOCKVIA_TOKEN}" }\n`,
  );
  const set = await ai.call("mockvia_apply_preset", { preset: "down" });
  expect(set.ok).toBe(true);
  expect((await read("mockvia_list_routes")).activePreset).toBe("down");
  expect(team.overrides.size).toBe(0);
  expect(team.sessions.size).toBe(1);
  await writeFile(join(dir, ".env"), "MOCKVIA_TOKEN=wrong-token-0123456789\n");
  const refused = await ai.call("mockvia_list_routes");
  expect(refused.ok).toBe(false);
  expect(refused.text).toContain("token ของ Mockvia");
  expect(refused.text).not.toContain("wrong-token");
});
