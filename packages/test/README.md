# @probevia/test

Types and autocomplete for [Probevia](https://github.com/patkam/probevia) tests written in TypeScript.

```sh
npm install --save-dev @probevia/test
```

```ts
import { test } from "@probevia/test";

test("search for a product", { tags: ["smoke"] }, async (p) => {
  await p.goto("/");
  await p.type({ into: { placeholder: "Search" }, text: "headphones" });
  await p.click({ role: "button", name: "Search" });
  await p.expect({ testId: "product-card", count: { min: 1 } });
});
```

Save the file as `tests/search.probe.ts` and run it with `probevia run`. The runner is a separate program: see [how to install Probevia](https://github.com/patkam/probevia#readme).

This package is only for your editor and `tsc`. Tests run without it, because Probevia brings its own copy. Use the same version as your Probevia, so that the steps your editor offers are the steps it can run.

- [Tests in TypeScript](https://probevia-docs.vercel.app/en/typescript)
- [เทสต์ที่เขียนเป็น TypeScript](https://probevia-docs.vercel.app/th/typescript)
