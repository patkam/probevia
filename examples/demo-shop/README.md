# ร้านตัวอย่างที่ run ได้จริง

ร้านเล็กๆ ที่เปิดบนเครื่องตัวเอง ไว้ลอง `probevia run` กับ browser จริงโดยไม่ต้องต่อเน็ต

run จากโฟลเดอร์หลักของ repo หนึ่งครั้ง

```sh
pnpm install
pnpm build
pnpm probevia install-browsers chromium
```

เปิดร้านทิ้งไว้ใน terminal แรก

```sh
node examples/demo-shop/server.mjs
```

run test ใน terminal ที่สอง

```sh
cd examples/demo-shop
node ../../packages/cli/dist/main.js run
node ../../packages/cli/dist/main.js run failing
```

test ที่ติด tag `member` ใช้ [flows/login.flow.yaml](flows/login.flow.yaml) ร่วมกัน หน้า login ของร้านรับอีเมลอะไรก็ได้ คู่กับรหัสผ่าน `demo-shop`

ไฟล์ `*.probe.ts` ใน `tests/` เป็น test ที่เขียนเป็น TypeScript run ด้วยคำสั่งเดียวกัน

คำสั่งแรกต้องผ่านทุก step คำสั่งที่สองตั้งใจให้พังที่ step ที่ 5 เพื่อดูว่า error บอกอะไร ทั้งสองคำสั่งบอก path ของ `report.html` ในบรรทัดสุดท้าย เปิดดูด้วย browser ได้เลย ใส่ `--headed` ถ้าอยากเห็นหน้าต่าง browser
