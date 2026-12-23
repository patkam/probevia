# ผลการ run

`probevia run` เก็บผลแต่ละครั้งแยกโฟลเดอร์ใน `probevia-results/` และบอก path ของ report ในบรรทัดสุดท้าย

```txt
probevia-results/20261223-141023-ab12cd/
├── report.html
├── results.json
├── junit.xml
└── assets/
    └── 01-search-chromium/
        ├── 05-failed.png
        └── 07-หลังค้นหา.png
```

- **`report.html`:** เปิดด้วย browser ได้โดยไม่ต้องต่อเน็ต เริ่มที่ step ที่พัง และสลับไทยกับอังกฤษได้ ภาพอยู่ใน `assets/` ถ้าจะย้ายหรือส่งให้คนอื่นต้องส่งทั้งโฟลเดอร์
- **`results.json`:** ข้อมูลเดียวกันสำหรับโปรแกรมอื่น มี `version` และตรวจด้วย `packages/schema/dist/results.schema.json` ได้
- **`errorAt` ใน `results.json`:** ไฟล์และบรรทัดของ error ที่เกิดในโค้ด TypeScript นอก step
- **`junit.xml`:** สำหรับ CI หนึ่งไฟล์เป็นหนึ่ง `testsuite` และแต่ละ browser เป็นหนึ่ง `testcase` ชื่อแบบ `ค้นหาสินค้า [chromium]`

## reusable steps

report แสดง `use` เป็นกลุ่มที่กดกางดูข้างในได้ กลุ่มที่มี step พังกางไว้ให้แล้ว ลำดับ step นับ step ข้างในกลุ่มด้วย ส่วน `results.json` ใส่ `file` และ `calls` ให้ step ที่มาจาก flow เพื่อบอกไฟล์และเส้นทางที่เรียก

## ภาพ

ตั้งด้วย `capture.screenshots` ใน [config](config.md)

| ค่า           | ภาพที่ได้นอกจาก step `screenshot`                       |
| ------------ | ---------------------------------------------------- |
| `off`        | ไม่มี                                                  |
| `on-failure` | ภาพตอนพัง                                             |
| `every-step` | ภาพหลังจบทุก step โดยรอให้หน้านิ่งไม่เกิน 500 ms และภาพตอนพัง |

เลขหน้าชื่อภาพคือลำดับ step ถ้าถ่ายภาพอัตโนมัติไม่ได้ test ไม่พังตาม แต่ report บอกเหตุผล

ค่าลับถูกแทนด้วย `••••` ในทุกไฟล์ที่เป็นข้อความ แต่ภาพแสดงหน้าเว็บตามจริง ถ้าหน้าเว็บแสดงค่าลับ ค่านั้นจะอยู่ในภาพ

## ใช้กับ CI

`--junit <file>` เขียน JUnit XML เพิ่มอีกที่ เพื่อให้ CI อ่านจาก path เดิมได้ทุกครั้ง

```sh
probevia run --junit test-results/junit.xml
```

path ของภาพใน `system-out` นับจากโฟลเดอร์ที่สั่ง run ให้สั่งจากรากของ repo และเก็บ `probevia-results/` เป็น artifact ด้วย

## ผลเก่า

เก็บ 50 ครั้งล่าสุด ที่เก่ากว่านั้นถูกลบหลัง run เสร็จ เปลี่ยนจำนวนได้ด้วย `keepRuns` ใน `settings` Probevia ลบเฉพาะโฟลเดอร์ที่ชื่อตรงกับรูปแบบของการ run
