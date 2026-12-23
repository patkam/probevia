import { defineTest } from "@probevia/test";

export default defineTest({
  name: "ค้นหาสินค้า (TypeScript)",
  tags: ["typescript"],
  target: "shop-web",
  steps: [
    { goto: "/" },
    {
      type: {
        into: {
          placeholder: "ค้นหาสินค้า",
          fallback: [
            { testId: "search-input" },
            { css: "header input[type=search]" },
          ],
        },
        text: "${keyword}",
      },
    },
    { click: { role: "button", name: "ค้นหา" } },
    { expect: { testId: "product-card", count: { min: 1 } } },
    {
      expect: {
        css: ".results .card:first-child .name",
        text: { contains: "${keyword}" },
      },
    },
    { expect: { url: { contains: "/search?q=" } } },
    { screenshot: "หลังค้นหา" },
  ],
});
