# test ที่เขียนเป็น TypeScript

ใช้เมื่อ test ต้องมี loop เงื่อนไข หรือเรียก API เตรียมข้อมูล ไฟล์ชื่อ `*.probe.ts` อยู่ใน `tests/` ร่วมกับไฟล์ YAML ได้ run ด้วย `probevia run` เหมือนกันโดยไม่ต้อง build

## test

```ts
import { test } from "@probevia/test";

test("ราคาสินค้าทุกตัว", { tags: ["smoke"] }, async (p) => {
  for (const name of ["หูฟัง", "ลำโพง"]) {
    await p.goto(`/search?q=${name}`);
    await p.expect({ testId: "product-card", count: { min: 1 } });
  }
});
```

- **step:** `p` มี method ชื่อเดียวกับ [step ใน YAML](test-file.md#step) ทุกตัว ค่าแรกคือค่าของ step ค่าที่สองคือส่วนที่เหลือ เช่น `p.click({ text: "ส่ง" }, { timeout: "5s" })` และ `p.use("login", { with: { email } })`
- **ข้อมูลของการ run:** `p.variables`, `p.env`, `p.browser` และ `p.baseUrl` ข้อความใน step ไม่ถูกแทนค่า `${name}` ให้ใช้ `p.variables.name` แทน ค่าที่ได้ระหว่าง run ก็อยู่ที่นี่ เช่น `p.variables.lastDownload` หลัง `p.download("report.csv")` หรือ `p.variables.orderId` หลัง `p.read({ from: { testId: "order" }, saveAs: "orderId" })` ส่วน `p.unique.id`, `p.unique.number` และ `p.unique.email` คือ[ค่าที่ไม่ซ้ำกัน](test-file.md#ค่าที่ไม่ซ้ำกัน)
- **ข้อมูลใช้ครั้งเดียว:** `p.pool.phone.number` อ่านค่าจาก [data pool](data-pool.md#typescript)
- **ค่าลับ:** ค่าจาก `p.env` ที่ชื่อดูเป็นค่าลับถูกแทนด้วย `••••` ในผลการ run
- **ตัวเลือก:** `tags`, `target`, `env`, `browsers`, `variables` และ `data` ความหมายเดียวกับ YAML
- **เมื่อ step พัง:** test พังทันที step หลังจากนั้นไม่ run แม้โค้ดจะดัก error ไว้
- **หนึ่งไฟล์มีหลาย test ได้** แต่ชื่อห้ามซ้ำกัน

## defineTest

field เดียวกับ YAML ทุกอย่าง รวมถึง `"${name}"` ใช้เมื่ออยากได้แค่ type และการเติมคำ

```ts
import { defineTest } from "@probevia/test";

export default defineTest({
  name: "ค้นหาสินค้า",
  steps: [{ goto: "/" }, { expect: { text: "ร้านตัวอย่าง" } }],
});
```

## beforeEach และ afterEach

run รอบทุก test ในไฟล์ ไม่ว่าจะเขียนไว้ก่อนหรือหลัง `test` ความหมายเดียวกับ [ใน YAML](test-file.md#beforeeach-และ-aftereach)

```ts
import { afterEach, beforeEach, test } from "@probevia/test";

beforeEach(async (p) => {
  await p.use("login");
});

afterEach(async (p) => {
  await p.goto("/cart/clear");
});
```

ใส่ได้หลายตัว run ตามลำดับที่เขียน `afterEach` ทุกตัว run แม้ตัวก่อนหน้าพัง

## สิ่งที่ควรรู้

- error ชี้บรรทัดในไฟล์ `.ts` ทั้งตอนโหลด ตอน step พัง และตอนโค้ดใน test พัง
- โค้ดนอก `test` ทำงานทุกครั้งที่โหลดไฟล์ แม้ไม่ได้เลือก test นั้น ให้เตรียมข้อมูลข้างใน `test`
- Probevia ใช้การลบ type ของ Node.js จึงใช้ `enum`, `namespace` และ parameter property ไม่ได้ และไม่อ่าน `paths` ใน `tsconfig.json`
- Probevia ไม่ตรวจ type ตอน run ให้ VS Code หรือ `tsc` ตรวจ

## การเติมคำใน VS Code

ติดตั้ง [`@probevia/test`](https://www.npmjs.com/package/@probevia/test) ในโปรเจกต์ ใช้เวอร์ชันเดียวกับ Probevia ส่วนการ run ไม่ต้องติดตั้ง package เพิ่ม

```sh
npm install --save-dev @probevia/test
```

ตัวอย่างใน repo นี้ใช้ `paths` ชี้ไปที่ source แทน ดู [examples/demo-shop/tsconfig.json](../examples/demo-shop/tsconfig.json)
