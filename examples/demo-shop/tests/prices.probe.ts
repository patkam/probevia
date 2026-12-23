import { test } from "@probevia/test";

const prices = {
  "สายชาร์จ USB-C": 199,
  ลำโพงพกพา: 890,
};

test("ราคาสินค้าทุกตัว", { tags: ["typescript"] }, async (p) => {
  await p.goto("/");
  for (const [name, price] of Object.entries(prices)) {
    await p.type({ into: { placeholder: "ค้นหาสินค้า" }, text: name });
    await p.click({ role: "button", name: "ค้นหา" });
    await p.expect({ css: ".card .price", text: `${price} บาท` });
  }
});

test("สมาชิกเห็นอีเมลของตัวเอง", { tags: ["typescript"] }, async (p) => {
  const email = `buyer-${Date.now()}@example.com`;
  await p.use("login", { with: { email } });
  await p.goto("/account");
  await p.expect({ testId: "email", text: email });
});
