import { expect, it } from "vitest";
import { SecretRegistry, type StorageSnapshot } from "../src/index.js";
import { StorageDiff } from "../src/storage-diff.js";

const origin = "https://shop.example";
const snapshot = (extra: Partial<StorageSnapshot> = {}): StorageSnapshot => ({
  origin,
  localStorage: {},
  sessionStorage: {},
  cookies: [],
  ...extra,
});
const cookie = (value: string, httpOnly = false) => ({
  name: "sid",
  value,
  domain: "shop.example",
  path: "/",
  httpOnly,
});

it("tells what was added, changed and removed since the last look", () => {
  const diff = new StorageDiff(new SecretRegistry());
  expect(
    diff.next(snapshot({ localStorage: { a: "1", b: "2" } })).changes,
  ).toEqual([
    { type: "localStorage", key: "a", change: "added", value: "1" },
    { type: "localStorage", key: "b", change: "added", value: "2" },
  ]);
  expect(
    diff.next(
      snapshot({
        localStorage: { a: "3" },
        sessionStorage: { a: "1" },
        cookies: [cookie("x")],
      }),
    ),
  ).toEqual({
    origin,
    changes: [
      { type: "localStorage", key: "a", change: "changed", value: "3" },
      { type: "sessionStorage", key: "a", change: "added", value: "1" },
      {
        type: "cookie",
        key: "sid",
        scope: "shop.example/",
        change: "added",
        value: "x",
      },
      { type: "localStorage", key: "b", change: "removed" },
    ],
  });
});

it("remembers each site, and what it could not read", () => {
  const diff = new StorageDiff(new SecretRegistry());
  const full = snapshot({ sessionStorage: { a: "1" } });
  diff.next(full);
  expect(diff.next(snapshot({ origin: "https://b.example" })).changes).toEqual(
    [],
  );
  expect(diff.next({ origin, cookies: [], localStorage: {} }).changes).toEqual(
    [],
  );
  expect(diff.next(full).changes).toEqual([]);
});

it("hides secrets and shortens long values and session cookies", () => {
  const secrets = new SecretRegistry();
  secrets.add("A", "pa55word");
  const values = (extra: Partial<StorageSnapshot>) =>
    new StorageDiff(secrets)
      .next(snapshot(extra))
      .changes.map(({ value }) => value);
  expect(
    values({
      localStorage: {
        access_token: "abc",
        note: "my pa55word",
        long: "x".repeat(3000),
      },
    }),
  ).toEqual(["••••", "my ••••", `${"x".repeat(2048)}…`]);
  expect(values({ cookies: [cookie("a8f3000000000e21", true)] })).toEqual([
    "a8f3…e21",
  ]);
  expect(values({ cookies: [cookie("short", true)] })).toEqual(["••••"]);
});
