# @probevia/test

Write [Probevia](https://github.com/patkam/probevia) web tests in TypeScript, with autocomplete and type checking for every step.

[ภาษาไทย](#ภาษาไทย) · [Guide](https://probevia-docs.vercel.app/en/typescript) · [Steps](https://probevia-docs.vercel.app/en/steps) · [Issues](https://github.com/patkam/probevia/issues)

Probevia is a free, open source tool for testing websites. QA people record and edit tests in its app, and developers can write the same tests in TypeScript when they need loops, conditions or an API call to prepare data.

## Install

1. Install Probevia, which runs the tests: the [app or the command line](https://github.com/patkam/probevia#install).
2. Add this package to your project, for your editor and `tsc`:

```sh
npm install --save-dev @probevia/test
```

Use the same version as your Probevia, so that the steps your editor offers are the steps it can run.

## Write a test

Save this as `tests/search.probe.ts`:

```ts
import { test } from "@probevia/test";

test("search for a product", { tags: ["smoke"] }, async (p) => {
  await p.goto("/");
  await p.type({ into: { placeholder: "Search" }, text: "headphones" });
  await p.click({ role: "button", name: "Search" });
  await p.expect({ testId: "product-card", count: { min: 1 } });
});
```

Run it from the folder that holds `probevia.config.yaml`. There is no build step.

```sh
probevia run
```

## What you can import

| Name                                  | Use                                                                               |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `test(name, options?, body)`          | A test written as a function. `body` gets `p`, which has a method for every step. |
| `defineTest({ name, steps })`         | A test written as data, with the same fields as a YAML test.                      |
| `beforeEach(body)`, `afterEach(body)` | Run before and after each test in the file.                                       |
| `Probe`, `ProbeBody`, `TestOptions`   | Types, for your own helper functions.                                             |

Besides the steps, `p` holds the data of the run:

| Name                     | Holds                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| `p.variables`            | Variables of the test and the environment                                                               |
| `p.env`                  | Environment variables                                                                                   |
| `p.pool`                 | A row from a [data pool](https://probevia-docs.vercel.app/en/data-pool), such as `p.pool.account.email` |
| `p.unique`               | Values that differ in every run: `id`, `number` and `email`                                             |
| `p.browser`, `p.baseUrl` | The browser and the address under test                                                                  |

## Share steps between tests

```ts
import { beforeEach, type Probe, test } from "@probevia/test";

async function search(p: Probe, text: string) {
  await p.type({ into: { placeholder: "Search" }, text });
  await p.click({ role: "button", name: "Search" });
}

beforeEach(async (p) => {
  await p.goto("/");
});

for (const word of ["headphones", "speaker"]) {
  test(`search for ${word}`, async (p) => {
    await search(p, word);
    await p.expect({ testId: "product-card", count: { min: 1 } });
  });
}
```

## Good to know

- This package holds only types and a small stub. Probevia brings its own copy, so tests run without it.
- Start tests with `probevia run`. `node` cannot run a `.probe.ts` file by itself.
- Types are not checked during a run. Let your editor or `tsc` do that.
- `enum`, `namespace` and parameter properties do not work, because Probevia strips types with Node.js.

## ภาษาไทย

เขียนเทสต์เว็บของ [Probevia](https://github.com/patkam/probevia) เป็น TypeScript โดย editor เติมคำและตรวจ type ให้ทุก step

Probevia เป็นเครื่องมือทดสอบเว็บแบบ open source ใช้ฟรี QA บันทึกและแก้เทสต์ในแอปได้ ส่วนนักพัฒนาเขียนเทสต์เป็น TypeScript ได้เมื่อต้องใช้ loop เงื่อนไข หรือเรียก API เพื่อเตรียมข้อมูล

1. ติดตั้ง Probevia ซึ่งเป็นตัวรันเทสต์ จาก[หน้าโปรเจกต์](https://github.com/patkam/probevia/blob/main/README.th.md)
2. ติดตั้งแพ็กเกจนี้ในโปรเจกต์ด้วย `npm install --save-dev @probevia/test` โดยใช้เวอร์ชันเดียวกับ Probevia
3. บันทึกไฟล์เทสต์เป็น `tests/ชื่อ.probe.ts` แล้วรันด้วย `probevia run`

แพ็กเกจนี้มีเฉพาะ type จึงรันเทสต์ได้แม้ไม่ได้ติดตั้ง อ่านต่อได้ที่[คู่มือเทสต์ TypeScript](https://probevia-docs.vercel.app/th/typescript)

## License

MIT
