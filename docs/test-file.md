# รูปแบบ test file

test หนึ่งตัวคือไฟล์ `*.probe.yaml` หนึ่งไฟล์

```yaml
name: ค้นหาสินค้า
tags: [smoke]
target: shop-web
env: [dev, staging]
browsers: [chromium, firefox]
variables:
  keyword: หูฟัง
steps:
  - goto: /
  - type: { into: { label: "ค้นหา" }, text: "${keyword}" }
  - click: { role: button, name: "ค้นหา" }
    timeout: 5s
  - expect: { text: "ผลการค้นหา" }
```

| field         | ความหมาย                                                                     |
| ------------- | ---------------------------------------------------------------------------- |
| `name`        | ชื่อ test ต้องมี                                                                 |
| `steps`       | รายการ step ต้องมีอย่างน้อยหนึ่งข้อ                                                 |
| `tags`        | ใช้เลือกด้วย `--tag`                                                            |
| `target`      | ชื่อเว็บใน `probevia.config.yaml` ไม่ใส่ได้ถ้า config มีเว็บเดียว                      |
| `env`         | run เฉพาะเมื่อเลือก environment ในรายการนี้                                       |
| `browsers`    | run ครั้งละหนึ่ง browser ตามรายการ ไม่ใส่จะใช้ `browser` ของ settings               |
| `beforeEach`  | step ที่ run ก่อน `steps`                                                       |
| `afterEach`   | step ที่ run หลัง `steps` แม้ test พัง                                            |
| `variables`   | ค่าที่ใช้ในไฟล์นี้ ทับค่าชื่อเดียวกันของ environment                                      |
| `data`        | ไฟล์ CSV หรือ Excel run หนึ่งครั้งต่อหนึ่งแถว ดู [ข้อมูลทดสอบ](#ข้อมูลทดสอบ-csv-และ-excel) |
| `createdBy`   | `mcp` เมื่อ AI สร้างผ่าน [MCP server](mcp.md)                                    |
| `needsReview` | `true` เมื่อรอคนตรวจ ลบออกเมื่อตรวจแล้ว                                           |

ถ้าต้องใช้ loop เงื่อนไข หรือเตรียมข้อมูลด้วยโค้ด เขียนเป็น [TypeScript](typescript.md) ได้

## beforeEach และ afterEach

แยก step เตรียมและเก็บกวาดออกจาก step ของ test ใช้ step ได้ทุกแบบรวมถึง `use`

```yaml
name: ลบสินค้าในตะกร้า
beforeEach:
  - use: login
steps:
  - goto: /cart
  - click: { role: button, name: "ลบ" }
afterEach:
  - goto: /cart/clear
```

- ถ้า `beforeEach` พัง test นับเป็นพังและ step ของ test ไม่ run
- `afterEach` run เสมอ ยกเว้นเปิด browser ไม่ได้ ถ้า `afterEach` พัง test นับเป็นพังด้วย
- ผลการ run แยกเป็น "ก่อน test" และ "หลัง test"

YAML หนึ่งไฟล์มี test เดียว ถ้าอยากให้หลาย test ใช้ hook ชุดเดียวกัน ใช้ [TypeScript](typescript.md#beforeeach-และ-aftereach) หรือรวม step เป็น [reusable steps](reusable-steps.md)

## browsers

ใช้ `chrome`, `msedge`, `chromium`, `firefox` และ `webkit` ได้ ([ความหมายของแต่ละตัว](config.md#browser)) ห้ามซ้ำกัน test หนึ่งตัวที่ใส่สอง browser จะ run สองรอบและมีผลแยกกัน ทุก browser ในรายการต้องมีในเครื่องก่อน

flag `--browser` ทับรายการนี้ทุก test เช่น `probevia run --browser chromium` จะ run ทุก test ใน chromium รอบเดียว ส่วน `--browser all` run ทุก test ใน `chromium`, `firefox` และ `webkit`

## variable

- `${name}` มาจากแถวของ [ข้อมูลทดสอบ](#ข้อมูลทดสอบ-csv-และ-excel), `variables` ของ test และของ environment ตามลำดับ
- ชื่อใช้ตัวอักษรไทยหรืออังกฤษ ตัวเลข และ `_` ได้ เช่น `${ผลขั้นต่ำ}` แต่ห้ามขึ้นต้นด้วยตัวเลข ส่วน `NAME` ใน `${env.NAME}` ใช้ได้เฉพาะอังกฤษ
- `${env.NAME}` มาจาก environment variable ของเครื่อง, `.env.<env>` และ `.env` ตามลำดับ
- `${pool.<ชื่อ>.<คอลัมน์>}` มาจาก[ข้อมูลใช้ครั้งเดียว](data-pool.md) ใช้ได้เฉพาะใน step
- `${unique.id}`, `${unique.number}` และ `${unique.email}` เป็นค่าที่ไม่ซ้ำกันในแต่ละครั้งที่ run ใช้ได้เฉพาะใน step ดู [ค่าที่ไม่ซ้ำกัน](#ค่าที่ไม่ซ้ำกัน)
- `$${name}` คือข้อความ `${name}` ตรงตัว
- ค่าที่อยู่ใน `{ }` หรือ `[ ]` ต้องมีเครื่องหมายคำพูดครอบ เช่น `{ text: "${name}" }`

ถ้าค่าไหนไม่มี test จะไม่เริ่ม run ยกเว้นค่าที่ได้ระหว่าง run คือ `${lastDownload}` และชื่อใน `saveAs` ของ `read` กับ `shell` ซึ่งใช้ได้ตั้งแต่ step ถัดไป และทับ variable ชื่อเดียวกัน ถ้า step นั้นไม่ได้ run step ที่ใช้ค่านี้จะพังพร้อมบอกเหตุผล

### ค่าที่ไม่ซ้ำกัน

ใช้กับข้อมูลที่เว็บไม่ยอมรับซ้ำ เช่น การสมัครสมาชิก

| variable           | ตัวอย่างค่า                      |
| ------------------ | ----------------------------- |
| `${unique.id}`     | `mjk2v0x1a7f3`                |
| `${unique.number}` | เลข 10 หลัก เช่น `4820193756`   |
| `${unique.email}`  | `qa-mjk2v0x1a7f3@example.com` |

ค่าคงเดิมตลอด test หนึ่งรอบ รวมถึงใน `beforeEach`, `afterEach` และ flow และเปลี่ยนใหม่เมื่อ run ครั้งถัดไป แถวถัดไป หรือเมื่อ `retries` ลองใหม่ `example.com` รับอีเมลไม่ได้ ถ้าต้องเปิดอีเมลอ่าน ให้ใช้ `qa+${unique.id}@โดเมนของคุณ`

## ข้อมูลทดสอบ CSV และ Excel

```yaml
name: ค้นหาสินค้า
data: data/keywords.csv
steps:
  - goto: /
  - type: { into: { label: "ค้นหา" }, text: "${keyword}" }
```

```csv
keyword,expected
รองเท้าวิ่ง,รองเท้าวิ่งรุ่น A
หูฟัง,หูฟังไร้สาย
```

- แถวแรกคือชื่อคอลัมน์ แต่ละคอลัมน์เป็น variable เช่น `${keyword}` ชื่อใช้กฎเดียวกับ [variable](#variable)
- test run หนึ่งครั้งต่อหนึ่งแถว ไม่นับหัวตารางและแถวว่าง แต่ละแถวมีผลแยกกันใน terminal, report, JUnit และแอป เช่น `ค้นหาสินค้า · แถวที่ 2: หูฟัง` ถ้าแถวไหนพัง ผลจะบอกแถวและบรรทัดในไฟล์ให้ไปตรวจ
- path นับจากโฟลเดอร์ของ project ไฟล์ต้องอยู่ใน project ใหญ่ไม่เกิน 10 MB และไม่เกิน 1000 แถว
- ในช่องใช้ `${name}` และ `${env.NAME}` ได้ รหัสผ่านให้ใส่เป็น `${env.NAME}` แทนค่าจริง ค่าในคอลัมน์ที่ชื่อดูเป็นค่าลับ เช่น `password` ถูกแทนด้วย `••••` ในผลการ run

ไฟล์ `.csv` ใช้ได้ทั้ง UTF-8, UTF-8 ที่ Excel บันทึก และ CSV ภาษาไทยแบบเดิมของ Windows (windows-874) คั่นด้วย `,` `;` หรือ tab ได้

ไฟล์ `.xlsx` ใช้ sheet แรก ถ้าจะใช้ sheet อื่นให้เขียน `data: { file: data/products.xlsx, sheet: ราคา }` วันที่อ่านเป็น `2026-12-23` ตัวเลขอ่านตามค่าจริง ไม่ใช่ตามรูปแบบที่แสดง และสูตรอ่านจากผลที่ Excel คำนวณไว้ตอนบันทึก

## locator

เลือกหนึ่งแบบ: `role` (ใส่ `name` ได้), `text`, `label`, `placeholder`, `testId` หรือ `css`

ใส่ `exact: true` เมื่อต้องการให้ข้อความตรงทั้งคำ และใส่ `fallback` เป็นรายการ locator สำรอง ตัวสำรองจะเริ่มใช้เมื่อหาตัวหลักไม่เจอหนึ่งในสี่ของ timeout หรือ 2 วินาที แล้วแต่อย่างไหนสั้นกว่า และผลการ run จะบอกว่าใช้ตัวไหน

```yaml
- click:
    role: button
    name: ค้นหา
    fallback:
      - testId: search-button
      - css: header button.search
```

`expect` ที่ไม่ได้ตรวจ `text` หรือ `value` คือตรวจว่ามี element ชื่อนั้นไหม ถ้าตัวหลักหาจากชื่อที่คนเห็น Probevia จะไม่ใช้ตัวสำรองที่เป็น `testId`, `css` หรือ `role` ที่ไม่มี `name` เพราะอาจเจอ element อื่นที่อยู่ตำแหน่งเดียวกันแล้ว test ผ่านทั้งที่ไม่ควร

element ใน iframe ใส่ `frame` เป็น CSS ของ iframe เช่น `click: { role: button, name: จ่ายเงิน, frame: "iframe[name=pay]" }` ถ้า iframe ซ้อนกันใส่เป็นรายการจากนอกเข้าใน

## step

ทุก step ใส่ `timeout` เช่น `500ms`, `5s` หรือ `1m` ได้

ใส่ `enabled: false` เพื่อปิด step ชั่วคราว step ที่ปิดไม่ถูก run และไม่อยู่ในผลการ run ถ้าปิดทุก step ใน `steps` test จะไม่เริ่ม run

`thumbnail` คือที่อยู่ของภาพเล็กที่แอปถ่ายไว้ตอน record ใช้แสดงในแอปเท่านั้น ไม่มีผลต่อการ run

| step          | ตัวอย่าง                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `goto`        | `goto: /contact`                                                                                   |
| `click`       | `click: { role: button, name: "ส่ง" }`                                                              |
| `doubleClick` | `doubleClick: { text: "ซื้อนม" }`                                                                    |
| `type`        | `type: { into: { label: "อีเมล" }, text: "qa@example.com" }`                                        |
| `press`       | `press: Enter` หรือ `press: { key: Escape, into: { css: body } }`                                   |
| `select`      | `select: { from: { label: "หัวข้อ" }, option: "สอบถาม" }`                                            |
| `hover`       | `hover: { text: "เมนู" }`                                                                           |
| `upload`      | `upload: { into: { label: "ไฟล์แนบ" }, files: assets/note.txt }`                                    |
| `wait`        | `wait: 500ms` หรือ `wait: { for: { testId: list }, state: hidden }`                                 |
| `screenshot`  | `screenshot: หลังกดส่ง` หรือ `screenshot: { name: "หัวเว็บ", area: element, element: { css: header } }` |
| `dialog`      | `dialog: accept` ดู [กล่องข้อความของ browser](#กล่องข้อความของ-browser)                                 |
| `tab`         | `tab: 2` หรือ `tab: close` ดู [แท็บใหม่](#แท็บใหม่)                                                      |
| `read`        | `read: { from: { testId: order }, saveAs: orderId }` ดู [เก็บค่าจากหน้าเว็บ](#เก็บค่าจากหน้าเว็บ)           |
| `shell`       | `shell: { run: "npm run seed", saveAs: orderId }` ดู [คำสั่ง shell](#คำสั่ง-shell)                      |
| `download`    | `download: report.csv` ดู [ไฟล์และการดาวน์โหลด](#ไฟล์และการดาวน์โหลด)                                   |
| `file`        | `file: { path: report.csv, expect: { sizeMin: 1, contains: "order_id" } }`                         |
| `mock`        | `mock: { route: post-login, response: error-500 }` ดู [mock API จาก Mockvia](mockvia.md)            |
| `expectMock`  | `expectMock: { route: post-login, times: 1 }` ดู [mock API จาก Mockvia](mockvia.md)                 |
| `use`         | `use: login` พร้อม `with: { email: "${env.QA_EMAIL}" }` ดู [reusable steps](reusable-steps.md)       |

ชื่อปุ่มของ `press` ใช้ตาม Playwright เช่น `Control+A` หรือ `ControlOrMeta+A` ที่ใช้ Ctrl บน Windows และ Cmd บน macOS

`area` ของ `screenshot` คือ `page`, `fullPage` หรือ `element`

### expect

| ต้องการตรวจ          | ตัวอย่าง                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------- |
| เห็นข้อความ           | `expect: { text: "ขอบคุณ" }`                                                              |
| เห็นหรือไม่เห็น element | `expect: { testId: cart, visible: true }` หรือ `hidden: true`                             |
| ข้อความใน element    | `expect: { css: h1, text: "ตะกร้า" }` หรือ `text: { contains: "ตะ" }`                      |
| ค่าในช่องกรอก         | `expect: { label: "อีเมล", value: "qa@example.com" }`                                     |
| จำนวน element       | `expect: { testId: card, count: 3 }` หรือ `count: { min: 1, max: 5 }`                     |
| URL                 | `expect: { url: { contains: "/search" } }`, `{ equals: ... }` หรือ `{ matches: "regex" }` |

ข้อความที่เขียนตรงๆ โดยไม่มี `contains` หมายถึงต้องเท่ากัน ส่วน `expect` ที่มีแค่ `text` หมายถึงเห็นข้อความนั้นบนหน้า

### storage

`type` คือ `localStorage`, `sessionStorage` หรือ `cookie`

```yaml
- storage: { type: localStorage, key: cart_id, value: "123", set: true }
- storage: { type: cookie, key: consent, expect: { exists: true } }
- storage: { type: localStorage, key: cart_id, remove: true }
- storage: { type: sessionStorage, clear: true }
```

การตั้ง cookie ใส่ `domain`, `path`, `httpOnly` และ `secure` ได้ ถ้าไม่ใส่จะใช้ host ของเว็บและ path `/` ส่วน `expect` ใช้ `equals`, `contains` หรือ `exists` และรอจนค่าตรงหรือหมด timeout

WebKit ไม่ส่ง cookie ที่ตั้ง `secure` ให้เว็บที่เปิดด้วย `http` แม้เป็น `127.0.0.1` ต่างจาก Chromium และ Firefox

- ก่อน `goto` แรก step นี้ใช้กับเว็บใน `target` หน้าเว็บจึงอ่านค่าที่ตั้งไว้ได้ตั้งแต่โหลดครั้งแรก
- หลัง `goto` ใช้กับเว็บที่เปิดอยู่ตอนนั้น
- `clear` ของ `localStorage` และ `sessionStorage` ล้างเฉพาะเว็บนั้น ส่วน `clear` ของ `cookie` ล้าง cookie ทั้งหมดของ test
- ค่าที่ตั้งไว้ไม่ติดไป test ถัดไป
- ถ้าชื่อ `key` ดูเป็นค่าลับ เช่น `access_token` ผลการ run จะแสดง `••••` แทนค่า

### กล่องข้อความของ browser

กล่องที่เว็บเปิดด้วย `alert`, `confirm` หรือ `prompt` ต้องใส่คำตอบไว้ก่อน step ที่เปิดกล่อง ถ้าไม่ใส่ probevia กดยกเลิกให้

```yaml
- dialog: accept
- click: { role: button, name: "ลบ" }
- dialog: { answer: accept, text: "ชื่อใหม่", message: { contains: "เปลี่ยนชื่อ" } }
- click: { role: button, name: "เปลี่ยนชื่อ" }
```

| field     | ความหมาย                                                       |
| --------- | -------------------------------------------------------------- |
| `answer`  | `accept` กดตกลง `dismiss` กดยกเลิก                              |
| `text`    | ข้อความที่กรอกใน `prompt` ก่อนกดตกลง ไม่ใส่จะใช้ค่าที่เว็บเติมไว้           |
| `message` | ข้อความที่ต้องเห็นในกล่อง เขียนแบบเดียวกับ `text` ของ [expect](#expect) |

- step ถัดไปรอจนกล่องเปิด ถ้าไม่เปิดภายใน timeout หรือข้อความไม่ตรง step นั้นพัง
- ถ้า step เดียวเปิดหลายกล่อง ใส่ `dialog` หลายครั้งตามลำดับ
- กล่องที่เว็บวาดเองเป็นส่วนหนึ่งของหน้า ใช้ `click` ได้ตามปกติ

### แท็บใหม่

```yaml
- click: { role: link, name: "ใบเสร็จ" }
- tab: 2
- expect: { text: "ใบเสร็จรับเงิน" }
- tab: close
```

- `tab: 2` รอจนแท็บที่ 2 เปิด แล้วทำ step ต่อไปในแท็บนั้น นับ 1 จากแท็บแรกตามลำดับที่เปิด เมื่อปิดแท็บไหน แท็บหลังจากนั้นเลื่อนขึ้นมาหนึ่งเลข
- `tab: close` ปิดแท็บปัจจุบันแล้วกลับไปแท็บที่ใช้ก่อนหน้า ถ้าเว็บปิดแท็บเองก็กลับไปแบบเดียวกัน
- ภาพหน้าจอมาจากแท็บที่ใช้อยู่ ส่วนวิดีโอเก็บเฉพาะแท็บแรก

### เก็บค่าจากหน้าเว็บ

```yaml
- read: { from: { testId: order }, saveAs: orderId, match: "A-[0-9]+" }
- goto: "/orders/${orderId}"
```

| field    | ความหมาย                                                                   |
| -------- | -------------------------------------------------------------------------- |
| `from`   | element ที่จะอ่าน ช่องกรอกได้ค่าในช่อง นอกนั้นได้ข้อความที่เห็น                          |
| `saveAs` | ชื่อ variable ที่เก็บค่า                                                         |
| `match`  | regular expression ของส่วนที่ต้องการ ถ้ามีวงเล็บเก็บเฉพาะในวงเล็บแรก ไม่ใส่คือเก็บทั้งหมด |

- step รอจนมีข้อความ หรือมีส่วนที่ตรงกับ `match`
- ค่าที่เก็บแสดงในผลการ run ถ้าชื่อใน `saveAs` ดูเป็นค่าลับ เช่น `access_token` จะแสดง `••••`
- อ่านช่องรหัสผ่านไม่ได้

### ไฟล์และการดาวน์โหลด

```yaml
- click: { role: link, name: "ดาวน์โหลด CSV" }
- download: report.csv
- file:
    { path: "${lastDownload}", expect: { sizeMin: 1, contains: "order_id" } }
```

`download` รอไฟล์ที่ step ก่อนหน้าเริ่มดาวน์โหลด แล้วเก็บด้วยชื่อที่ตั้งไว้ใน `assets/downloads/` ของการ run ถ้ากดดาวน์โหลดหลายไฟล์ ให้ใส่ `download` หนึ่งครั้งต่อไฟล์ ไฟล์ที่เริ่มก่อนได้ก่อน `${lastDownload}` คือ path เต็มของไฟล์ล่าสุด

WebKit บน Linux เปิดไฟล์ข้อความ เช่น CSV ในหน้าเว็บแทนการดาวน์โหลด แม้ server ส่ง `Content-Disposition: attachment` step นี้จึงไม่เจอไฟล์ ยกเว้นลิงก์มี attribute `download` ส่วน Chromium และ Firefox ใช้ได้ทั้งสองแบบ

`file` ตรวจไฟล์ใดก็ได้บนเครื่อง `path` นับจากโฟลเดอร์ที่มี `probevia.config.yaml` และใส่การตรวจได้หลายอย่างพร้อมกัน

| field                | ความหมาย                                                      |
| -------------------- | ------------------------------------------------------------- |
| `exists`             | `true` ต้องมีไฟล์ `false` ต้องไม่มี และใช้คู่กับการตรวจอื่นไม่ได้           |
| `sizeMin`, `sizeMax` | ขนาดเป็น byte                                                  |
| `contains`           | มีข้อความนี้ ใช้กับไฟล์ข้อความ เช่น CSV และ JSON ที่เป็น UTF-8 หรือ UTF-16 |
| `sha256`             | hash ของทั้งไฟล์                                                 |

ถ้ายังไม่ตรง step นี้รอจนตรงหรือหมด timeout แล้วพังพร้อมบอกค่าจริง

### คำสั่ง shell

ใช้เตรียมหรือล้างข้อมูล เช่น seed ฐานข้อมูลก่อน test

```yaml
- shell: { run: "npm run seed", cwd: backend, saveAs: orderId }
  timeout: 60s
- goto: "/orders/${orderId}"
```

| field            | ความหมาย                                                                  |
| ---------------- | ------------------------------------------------------------------------- |
| `run`            | คำสั่ง ต้องมี                                                                 |
| `cwd`            | โฟลเดอร์ที่ run ไม่ใส่คือโฟลเดอร์ที่มี `probevia.config.yaml`                       |
| `expectExitCode` | exit code ที่ถือว่าผ่าน ไม่ใส่คือ `0`                                             |
| `saveAs`         | เก็บข้อความทั้งหมดใน stdout ที่ตัดช่องว่างหัวท้ายแล้วเป็น variable ถ้าไม่มีข้อความ step พัง |

- ใช้ cmd บน Windows, zsh บน macOS และ sh บน Linux ถ้าอยากใช้ PowerShell ให้เขียน `run: powershell -Command "..."`
- บน Windows step ตั้ง code page เป็น UTF-8 (65001) ให้คำสั่งก่อน ข้อความไทยที่คำสั่งพิมพ์จึงอ่านออกใน report
- คำสั่งได้ environment variable ของเครื่องและค่าจาก `.env`
- step รอจนคำสั่งจบ ถ้าเกิน `timeout` คำสั่งและ process ลูกถูกปิด และปิดด้วยเมื่อหยุด run กลางทาง จึงใช้เปิด server ทิ้งไว้ไม่ได้
- exit code, stdout และ stderr อยู่ใน report ถ้ายาวเกิน 20,000 ตัวอักษรเก็บเฉพาะช่วงท้าย
- ถ้าชื่อใน `saveAs` ดูเป็นค่าลับ เช่น `access_token` ค่านั้นถูกแทนด้วย `••••` ในผลการ run

test file ที่มี step นี้สั่งงานเครื่องได้ทุกอย่างเท่ากับคุณ อ่านก่อน run ถ้าได้ไฟล์มาจากคนอื่น

## ให้ VS Code ช่วยเติมคำ

ลง extension YAML ของ Red Hat และ run `pnpm build` หนึ่งครั้ง repo นี้ตั้ง `yaml.schemas` ไว้แล้วใน `.vscode/settings.json`
