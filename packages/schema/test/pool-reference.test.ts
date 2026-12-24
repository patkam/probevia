import { expect, it } from "vitest";
import { parsePoolReference } from "../src/index.js";

it("reads the pool and the column of a reference", () => {
  expect(parsePoolReference("pool.phone.number")).toEqual({
    pool: "phone",
    column: "number",
  });
  expect(parsePoolReference("pool.คูปอง-2026.รหัส")).toEqual({
    pool: "คูปอง-2026",
    column: "รหัส",
  });
});

it.each([
  "number",
  "pool.phone",
  "pool.phone.a.b",
  "pool.my phone.number",
  "pool.phone.1st",
])("does not read %s", (name) => {
  expect(parsePoolReference(name)).toBeUndefined();
});
