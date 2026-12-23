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
    │   └── 07-หลังค้นหา.png
    └── downloads/
        └── 02-orders-chromium/
            └── 03-report.csv
```

- **`report.html`:** เปิดด้วย browser ได้โดยไม่ต้องต่อเน็ต เริ่มที่ step ที่พัง และสลับไทยกับอังกฤษได้ ภาพอยู่ใน `assets/` ถ้าจะย้ายหรือส่งให้คนอื่นต้องส่งทั้งโฟลเดอร์
- **`results.json`:** ข้อมูลเดียวกันสำหรับโปรแกรมอื่น มี `version` และตรวจด้วย `packages/schema/dist/results.schema.json` ได้
- **`errorAt` ใน `results.json`:** ไฟล์และบรรทัดของ error ที่เกิดในโค้ด TypeScript นอก step
- **`junit.xml`:** สำหรับ CI หนึ่งไฟล์เป็นหนึ่ง `testsuite` และแต่ละ browser เป็นหนึ่ง `testcase` ชื่อแบบ `ค้นหาสินค้า [chromium]`

## reusable steps

report แสดง `use` เป็นกลุ่มที่กดกางดูข้างในได้ กลุ่มที่มี step พังกางไว้ให้แล้ว ลำดับ step นับ step ข้างในกลุ่มด้วย ส่วน `results.json` ใส่ `file` และ `calls` ให้ step ที่มาจาก flow เพื่อบอกไฟล์และเส้นทางที่เรียก

## ผลใน terminal

เลือกด้วย `--reporter`

| ค่า                 | ที่แสดง                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `pretty` (ค่าเริ่มต้น) | ทุก step ของทุก test step ที่พังบอก error ไฟล์และบรรทัด ท้าย test บอก path ของภาพ                                     |
| `dot`              | `.` หรือ `F` ต่อหนึ่งรอบ แล้วรายละเอียดเฉพาะที่พัง                                                                     |
| `json`             | เนื้อหาเดียวกับ `results.json` ใน stdout อย่างเดียว ข้อความอื่นไปที่ stderr path ของภาพนับจากโฟลเดอร์ `id` ใน `resultsDir` |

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

เลขหน้าชื่อภาพคือลำดับ step ถ้าถ่ายภาพอัตโนมัติไม่ได้ test ไม่พังตาม แต่ report บอกเหตุผล

ค่าลับถูกแทนด้วย `••••` ในทุกไฟล์ที่เป็นข้อความ แต่ภาพแสดงหน้าเว็บตามจริง ถ้าหน้าเว็บแสดงค่าลับ ค่านั้นจะอยู่ในภาพ

## ใช้กับ CI

`--junit <file>` เขียน JUnit XML เพิ่มอีกที่ เพื่อให้ CI อ่านจาก path เดิมได้ทุกครั้ง

```sh
probevia run --junit test-results/junit.xml
```

path ของภาพใน `system-out` และของ test file ใน `file` นับจากโฟลเดอร์ที่สั่ง run ให้สั่งจากรากของ repo และเก็บ `probevia-results/` เป็น artifact ด้วย

GitHub Actions แสดงผลได้ด้วย action ที่อ่าน JUnit

```yaml
- uses: mikepenz/action-junit-report@v5
  if: always()
  with:
    report_paths: test-results/junit.xml
    annotate_only: true
    detailed_summary: true
```

GitLab CI แสดงผลในแท็บ Tests ของ pipeline และเปิดภาพของ test ที่พังได้จากหน้ารายละเอียด

```yaml
probevia:
  script: probevia run --junit test-results/junit.xml
  artifacts:
    when: always
    paths: [probevia-results/]
    reports:
      junit: test-results/junit.xml
```

## ไฟล์ที่ดาวน์โหลด

ไฟล์จาก step `download` เปิดได้จาก step นั้นใน report และอยู่ใน `downloads` ของ `results.json` กับ `system-out` ของ JUnit ด้วย ถ้า run ซ้ำ เก็บเฉพาะไฟล์ของรอบสุดท้าย Probevia ไม่แก้เนื้อหาไฟล์ ถ้าในไฟล์มีค่าลับ ค่านั้นจะอยู่ใน report ด้วย

## ผลเก่า

เก็บ 50 ครั้งล่าสุด ที่เก่ากว่านั้นถูกลบหลัง run เสร็จ เปลี่ยนจำนวนได้ด้วย `keepRuns` ใน `settings` Probevia ลบเฉพาะโฟลเดอร์ที่ชื่อตรงกับรูปแบบของการ run
