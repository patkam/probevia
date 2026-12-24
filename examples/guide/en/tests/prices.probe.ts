import { test } from "@probevia/test";

const prices = { a1: "1290", b2: "2490", "usb-c": "199" };

test("Price of every product", { tags: ["smoke"] }, async (p) => {
  for (const [id, price] of Object.entries(prices)) {
    await p.goto(`/en/products/${id}`);
    await p.expect({ testId: "price", text: { contains: price } });
  }
});
