# ผลการ run

`probevia run` เก็บผลแต่ละครั้งแยกโฟลเดอร์ใน `probevia-results/` และบอก path ของ report ในบรรทัดสุดท้าย

```txt
probevia-results/20261223-141023-ab12cd/
├── report.html
├── results.json
├── junit.xml
└── assets/
    ├── 01-search-chromium/
    │   ├── 05-failed.png
    │   ├── 05-failed.png.js
    │   ├── 07-หลังค้นหา.png
    │   ├── 07-หลังค้นหา.png.js
    │   ├── network.har
    │   ├── network.js
    │   ├── video.mp4
    │   └── video.mp4.js
    └── downloads/
        └── 02-orders-chromium/
            └── 03-report.csv
```

- **`report.html`:** เปิดด้วย browser ได้โดยไม่ต้องต่อเน็ต เริ่มที่ step ที่พัง และสลับไทยกับอังกฤษได้ ภาพ video และ network อยู่ใน `assets/` ถ้าจะย้ายหรือส่งให้คนอื่นต้องส่งทั้งโฟลเดอร์
- **ปุ่มดาวน์โหลดใน `report.html`:** เก็บภาพของ step หรือวิดีโอของ test ไปแนบที่อื่นได้ ชื่อไฟล์บอก test และ step เช่น `search-run-step-5.png` กับ `search-run.mp4` Chrome ไม่ยอมดาวน์โหลดไฟล์ข้าง report ที่เปิดจากเครื่องโดยตรง จึงมีสำเนา `.js` ของภาพและวิดีโอแต่ละไฟล์ ถ้าลบสำเนาทิ้ง ปุ่มจะเปิดไฟล์แทน
- **`results.json`:** ข้อมูลเดียวกันสำหรับโปรแกรมอื่น มี `version` และตรวจด้วย `packages/schema/dist/results.schema.json` ได้ path ทุกตัวนับจากราก project หรือโฟลเดอร์ของการ run จึงย้ายไปเครื่องอื่นได้
- **`id`, `source` และ `git` ใน `results.json`:** `id` เป็น UUID `source` บอกว่าสั่งจาก `app`, `cli` หรือ `mcp` ส่วน `git` มี commit และ branch ขณะ run ถ้า project อยู่ใน git ไฟล์ `version: 1` จาก Probevia รุ่นก่อนยังเปิดได้
- **`stopped` ใน `results.json`:** มีเมื่อ run ถูกหยุดก่อนจบ step ที่ยังไม่ได้ทำเป็น `skipped`
- **`problem` ใน step ที่พัง:** ชนิดของปัญหา เช่น `notFound`, `text`, `url` กับค่าที่คาดไว้และค่าที่เจอ ไม่มีเมื่อไม่รู้ชนิด
- **`step` ใน `results.json`:** step ที่ run จริงหลังแทนตัวแปร ค่าลับเป็น `••••`
- **`errorAt` ใน `results.json`:** ไฟล์และบรรทัดของ error ที่เกิดในโค้ด TypeScript นอก step
- **`junit.xml`:** สำหรับ CI หนึ่งไฟล์เป็นหนึ่ง `testsuite` และแต่ละ browser เป็นหนึ่ง `testcase` ชื่อแบบ `ค้นหาสินค้า [chromium]`

## ประวัติการ run

ทุกครั้งที่ run จบ ไม่ว่าจากแอป CLI หรือ MCP ผลจะลงใน `probevia-results/history.db` ซึ่งเป็น SQLite ไฟล์เดียว แอปและ CLI จึงเห็นประวัติชุดเดียวกัน และ run พร้อมกันได้

- ข้อมูลจริงยังอยู่ใน `results.json` ของแต่ละโฟลเดอร์ `history.db` เป็นสำเนาไว้ค้นให้เร็ว โฟลเดอร์ที่เพิ่มหรือลบเองจะถูกนับใหม่ครั้งต่อไปที่เปิด
- ถ้าไฟล์นี้หายหรือเสีย Probevia สร้างใหม่ให้เอง หรือสั่ง `probevia history rebuild` ไฟล์ที่เสียเก็บไว้เป็น `history.db.broken`
- อย่าเปิดไฟล์นี้ในโฟลเดอร์ที่แชร์ผ่านเครือข่าย SQLite แบบที่ใช้ทำงานได้เฉพาะบนเครื่องเดียว

## reusable steps

report แสดง `use` เป็นกลุ่มที่กดกางดูข้างในได้ กลุ่มที่มี step พังกางไว้ให้แล้ว ลำดับ step นับ step ข้างในกลุ่มด้วย ส่วน `results.json` ใส่ `file` และ `calls` ให้ step ที่มาจาก flow เพื่อบอกไฟล์และเส้นทางที่เรียก

## ผลใน terminal

เลือกด้วย `--reporter`

| ค่า                 | ที่แสดง                                                                                                             |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `pretty` (ค่าเริ่มต้น) | ทุก step ของทุก test step ที่พังบอก error ไฟล์และบรรทัด ท้าย test บอก path ของภาพ                                         |
| `dot`              | `.` หรือ `F` ต่อหนึ่งรอบ แล้วรายละเอียดเฉพาะที่พัง                                                                         |
| `json`             | เนื้อหาเดียวกับ `results.json` ใน stdout อย่างเดียว ข้อความอื่นไปที่ stderr path ของภาพนับจากโฟลเดอร์ `folder` ใน `resultsDir` |

ใช้สีเฉพาะเมื่อ output เป็น terminal และไม่ได้ตั้ง `NO_COLOR` หรือ `CI`

```sh
probevia run --reporter json > results.json
```

## run ซ้ำเมื่อพัง

`probevia run --retries 2` หรือ `settings.retries: 2` run test ที่พังซ้ำได้อีกไม่เกิน 2 ครั้ง แต่ละครั้งเปิด browser ใหม่

- **ผ่านในรอบหลัง:** นับเป็นผ่าน exit code เป็น 0 และติดป้าย `flaky` ใน terminal, report และ JUnit (`flakyFailure`)
- **พังทุกรอบ:** นับเป็นพัง รอบก่อนหน้าอยู่ใน JUnit เป็น `rerunFailure`
- **ภาพและ step:** เก็บของรอบสุดท้าย ส่วน `attempts` ใน `results.json` มีผล เวลา และ error ของทุกรอบ

test ที่เป็น TypeScript run โค้ดใหม่ทั้ง test ในทุกรอบ

## ภาพ

ตั้งด้วย `capture.screenshots` ใน [config](config.md)

| ค่า           | ภาพที่ได้นอกจาก step `screenshot`                       |
| ------------ | ---------------------------------------------------- |
| `off`        | ไม่มี                                                  |
| `on-failure` | ภาพตอนพัง                                             |
| `every-step` | ภาพหลังจบทุก step โดยรอให้หน้านิ่งไม่เกิน 500 ms และภาพตอนพัง |

ใน `every-step` step `expect`, `wait` และการตรวจ `storage` ที่ผ่านภายใน 50 ms ใช้ภาพเดียวกับ step ก่อนหน้า เพราะไม่มี step ไหนสั่งหน้าเว็บระหว่างนั้น

บนเครื่องที่ลอง โหมดนี้ใช้เวลาเพิ่มราว 20 ms ต่อ step test 20 step ช้าลงไม่ถึง 10% เมื่อเว็บใช้เวลาตอบราว 500 ms ขึ้นไป ถ้าเว็บตอบเร็วกว่านั้น สัดส่วนจะสูงขึ้น

`capture.fullPage: true` ถ่ายภาพอัตโนมัติทั้งหน้าเว็บ ไม่ใช่แค่ส่วนที่เห็นบนจอ

เลขหน้าชื่อภาพคือลำดับ step ถ้าถ่ายภาพอัตโนมัติไม่ได้ test ไม่พังตาม แต่ report บอกเหตุผล

ค่าลับถูกแทนด้วย `••••` ในทุกไฟล์ที่เป็นข้อความ แต่ภาพแสดงหน้าเว็บตามจริง ถ้าหน้าเว็บแสดงค่าลับ ค่านั้นจะอยู่ในภาพ

## video

ตั้งด้วย `capture.video` หรือ `--video`

| ค่า           | video ที่เก็บ                    |
| ------------ | ----------------------------- |
| `off`        | ไม่อัด                          |
| `on-failure` | อัดทุก test แต่เก็บเฉพาะ test ที่พัง |
| `always`     | เก็บทุก test                    |

- **ดูใน report:** กด step แล้ว video เลื่อนไปที่เวลาเริ่มของ step นั้น
- **ขนาด:** `capture.resolution` ย่อหรือขยายภาพโดยคงสัดส่วนและเติมขอบดำ ใช้ `window` ถ้าต้องการขนาดเท่าหน้าต่าง browser
- **ความลื่น:** `capture.frameRate` กำหนดจำนวนภาพต่อวินาทีของไฟล์ แต่ browser ส่งภาพมาไม่เกินประมาณ 25 ภาพต่อวินาที ตั้งสูงกว่านี้จึงไม่ลื่นขึ้น
- **ไฟล์:** MP4 (H.264) แปลงด้วย `ffmpeg-static` หรือ `ffmpeg` ในเครื่อง ถ้าแปลงไม่ได้จะเก็บเป็น WebM และเตือน test ไม่พังตาม
- **ค่าลับ:** video แสดงหน้าเว็บตามจริงเหมือนภาพ ไม่มีการปิดค่า

การอัดทำให้ test ช้าลง ถ้าไม่ใช้ให้ตั้งเป็น `off`

## Network

`network: true` เก็บ request ของแต่ละ test เป็น HAR 1.2 ใน `network.har` และบอกว่าแต่ละ request เกิดใน step ไหน

- **ดูใน report:** กรองตาม URL, status และชนิดได้ คัดลอก body หรือ cURL ได้ และกด Save HAR เพื่อบันทึกไฟล์
- **ค่าลับ:** ค่าจาก `.env` และ header, cookie หรือ field ที่ชื่อบอกว่าเป็นค่าลับถูกแทนด้วย `••••` cURL ที่คัดลอกจึงต้องใส่ค่าเหล่านี้เองก่อนใช้ ข้อมูลอื่น เช่น ชื่อหรืออีเมลใน response ยังอยู่ ให้ตรวจไฟล์ก่อนส่งให้คนอื่น
- **เนื้อหาที่ใหญ่เกิน 1 MB:** ไม่เก็บ
- **`network.js`:** ข้อมูลเดียวกับ `network.har` ให้ `report.html` อ่านได้โดยไม่ต้องมี server

## Mock

แท็บ Mock มีเฉพาะ test ที่ใช้ Mockvia และ report มีส่วน mock coverage ของทั้ง run ดู [mock API จาก Mockvia](mockvia.md#ผลการ-run)

## Storage

`storage: true` อ่าน localStorage, sessionStorage และ cookie หลังแต่ละ step แท็บ Storage แสดงค่าหลัง step ที่เลือก และบอกว่าค่าไหนใหม่ เปลี่ยน หรือถูกลบใน step นั้น

ค่าที่ชื่อบอกว่าเป็นค่าลับแสดงเป็น `••••` cookie แบบ HttpOnly แสดงแค่ต้นกับท้าย และค่ายาวเกิน 2,048 ตัวอักษรถูกตัด

## ใช้กับ CI

`--junit <file>` เขียน JUnit XML เพิ่มอีกที่ เพื่อให้ CI อ่านจาก path เดิมได้ทุกครั้ง

```sh
probevia run --junit test-results/junit.xml
```

path ของภาพใน `system-out` และของ test file ใน `file` นับจากโฟลเดอร์ที่สั่ง run ให้สั่งจากรากของ repo และเก็บ `probevia-results/` เป็น artifact ด้วย

ตัวอย่างของ GitHub Actions, GitLab CI และ Jenkins อยู่ใน[คู่มือ CI](ci.md)

## ไฟล์ที่ดาวน์โหลด

ไฟล์จาก step `download` เปิดได้จาก step นั้นใน report และอยู่ใน `downloads` ของ `results.json` กับ `system-out` ของ JUnit ด้วย ถ้า run ซ้ำ เก็บเฉพาะไฟล์ของรอบสุดท้าย Probevia ไม่แก้เนื้อหาไฟล์ ถ้าในไฟล์มีค่าลับ ค่านั้นจะอยู่ใน report ด้วย

## ผลเก่า

เก็บ 50 ครั้งล่าสุด ที่เก่ากว่านั้นถูกลบหลัง run เสร็จ เปลี่ยนจำนวนได้ด้วย `keepRuns` ใน `settings` Probevia ลบเฉพาะโฟลเดอร์ที่ชื่อตรงกับรูปแบบของการ run
