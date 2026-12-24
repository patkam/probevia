import { expect, it } from "vitest";
import { looksSecret, secretBehind } from "../src/index.js";

it("recognizes names of secrets", () => {
  expect(["QA_TOKEN", "apiKey", "รหัสผ่าน"].every(looksSecret)).toBe(true);
  expect(["user", "keyword"].some(looksSecret)).toBe(false);
});

it("finds the secret that a value stands for", () => {
  expect(secretBehind("${env.PIN}")).toBe("PIN");
  for (const value of ["a${env.PIN}", "$${env.PIN}", "${pin}", 1]) {
    expect(secretBehind(value)).toBeUndefined();
  }
});
