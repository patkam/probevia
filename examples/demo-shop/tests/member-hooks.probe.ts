import { afterEach, beforeEach, test } from "@probevia/test";

beforeEach(async (p) => {
  await p.use("login");
});

afterEach(async (p) => {
  await p.storage({ type: "cookie", clear: true });
});

test("เห็นอีเมลในหน้าบัญชี", { tags: ["typescript"] }, async (p) => {
  await p.goto("/account");
  await p.expect({ testId: "email", text: "qa@example.com" });
});

test("ค้นหาได้หลัง login", { tags: ["typescript"] }, async (p) => {
  await p.goto(`/search?q=${p.variables.keyword}`);
  await p.expect({ testId: "product-card", count: { min: 1 } });
});
