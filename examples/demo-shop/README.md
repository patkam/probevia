# ร้านตัวอย่างที่ run ได้จริง

ร้านเล็กๆ ที่เปิดบนเครื่องตัวเอง ไว้ลอง `probevia run` กับ browser จริงโดยไม่ต้องต่อเน็ต

run จากโฟลเดอร์หลักของ repo หนึ่งครั้ง

```sh
pnpm install
pnpm build
pnpm probevia install-browsers auto
```

เปิดร้านทิ้งไว้ใน terminal แรก

```sh
node examples/demo-shop/server.mjs
```

run test ใน terminal ที่สอง

```sh
pnpm probevia run examples/demo-shop/tests
pnpm probevia run examples/demo-shop/failing
```

คำสั่งแรกต้องผ่านทุก test คำสั่งที่สองตั้งใจให้พังเพื่อดูว่า error และ report บอกอะไร test ชุดนี้อยู่ใน `failing/` และติด tag `demo-fail` ทั้งสองคำสั่งบอก path ของ `report.html` ในบรรทัดสุดท้าย เปิดดูด้วย browser ได้เลย ใส่ `--headed` ถ้าอยากเห็นหน้าต่าง browser

run ในทั้ง Chromium, Firefox และ WebKit

```sh
pnpm probevia install-browsers all
pnpm probevia run examples/demo-shop/tests --browser all
```

## test ที่มี

| ไฟล์ใน `tests/`                              | ตัวอย่างของ                                                  |
| ------------------------------------------- | ---------------------------------------------------------- |
| `search.probe.yaml`                         | ค้นหาสินค้า locator สำรอง และภาพที่ตั้งชื่อเอง                      |
| `search-data.probe.yaml`                    | หนึ่ง test ต่อหนึ่งแถวใน [data/keywords.csv](data/keywords.csv) |
| `search-csv.probe.ts`                       | แบบเดียวกันที่อ่านไฟล์ด้วยโค้ด                                     |
| `product.probe.yaml`                        | หน้ารายละเอียดสินค้า                                           |
| `product-english.probe.yaml`                | หน้าร้านภาษาอังกฤษที่ `/en`                                     |
| `price-filter.probe.yaml`                   | กรองผลค้นหาตามราคา                                          |
| `cart.probe.yaml`, `cart-remove.probe.yaml` | ใส่และลบสินค้าในตะกร้า ตรวจ localStorage                       |
| `welcome.probe.yaml`                        | ตั้ง localStorage ก่อนเปิดหน้า                                  |
| `download.probe.yaml`                       | ดาวน์โหลดและตรวจไฟล์                                         |
| ไฟล์ที่ติด tag `member`                         | ใช้ [flows/login.flow.yaml](flows/login.flow.yaml) ร่วมกัน    |
| ไฟล์ `*.probe.ts`                            | test ที่เขียนเป็น TypeScript                                   |

หน้า login ของร้านรับอีเมลอะไรก็ได้ คู่กับรหัสผ่าน `demo-shop`
