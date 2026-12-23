import { join } from "node:path";
import { expect, it } from "vitest";
import {
  displayPath,
  formatDiagnostic,
  looksSecret,
  parseDuration,
  SecretRegistry,
} from "../src/index.js";

it("parses durations", () => {
  expect(["500ms", "1.5s", "2m"].map(parseDuration)).toEqual([
    500, 1500, 120_000,
  ]);
  expect(() => parseDuration("5")).toThrow(RangeError);
});

it("formats a diagnostic", () => {
  const file = join("/work", "tests", "a.probe.yaml");
  expect(formatDiagnostic({ message: "x" })).toBe("x");
  expect(formatDiagnostic({ file, message: "x" }, "/work")).toBe(
    "tests/a.probe.yaml x",
  );
  expect(formatDiagnostic({ file, line: 3, message: "x" }, "/work")).toBe(
    "tests/a.probe.yaml:3:1 x",
  );
  expect(displayPath(file, "/other")).toBe(file);
});

it("masks the longest secret first and leaves short plain values", () => {
  const secrets = new SecretRegistry();
  secrets.add("A", "abcd");
  secrets.add("B", "abcdef");
  secrets.add("PORT", "80");
  secrets.add("PASSWORD", "xy");
  secrets.add("EMPTY_TOKEN", "");
  expect(secrets.mask("abcdef abcd 80 xy")).toBe("•••• •••• 80 ••••");
  expect(looksSecret("api_key")).toBe(true);
  expect(looksSecret("รหัสผ่าน")).toBe(true);
  expect(looksSecret("email")).toBe(false);
});
