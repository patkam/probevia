# รูปแบบ probevia.config.yaml

ไฟล์นี้อยู่ที่ราก project เก็บใน git ได้ CLI หาไฟล์จาก path ของ test ที่สั่ง run ขึ้นไปจนเจอ ถ้าไม่ใส่ path หรือไม่เจอ จะหาจากโฟลเดอร์ปัจจุบัน ตัวอย่างเต็มอยู่ใน [examples/shop](../examples/shop/probevia.config.yaml)

```yaml
version: 1
name: ร้านตัวอย่าง
targets:
  shop-web:
    baseUrl: https://shop.example.com
defaultEnv: dev
environments:
  dev:
    targets:
      shop-web:
        baseUrl: https://dev.shop.example.com
    variables:
      keyword: หูฟัง
  staging:
    settings:
      timeout: 20s
settings:
  browser: chromium
  timeout: 10s
```

`probevia init` สร้างไฟล์นี้จากแม่แบบ `web` พร้อม `tests/smoke.probe.yaml`, `flows/login.flow.yaml`, `data/keywords.csv` และ `.env.example` ถ้าไม่ใส่ `--env` จะได้ `dev` และ `staging` ที่ชี้ URL เดียวกัน ให้แก้ URL ของ `staging` เอง แม่แบบอยู่ใน [packages/core/templates](../packages/core/templates)

- **`targets`:** เว็บเป้าหมายและ `baseUrl` เริ่มต้น test อ้างด้วยชื่อ
- **`environments`:** แต่ละชุดทับ `baseUrl` แยกตามชื่อเว็บ และมี `variables` กับ `settings` ของตัวเอง เว็บที่ไม่ได้ทับใช้ `baseUrl` เริ่มต้น
- **`defaultEnv`:** ใช้เมื่อไม่ใส่ `--env` ถ้ามีหลาย environment ต้องมีอย่างใดอย่างหนึ่ง
- **`pools`:** คอลัมน์ลับและเกณฑ์เตือนของ[ข้อมูลใช้ครั้งเดียว](data-pool.md#ค่าลับ)
- **`mcp`:** สิ่งที่ AI ทำได้ผ่าน [MCP server](mcp.md) ดู [mcp](#mcp)

## settings

| field                 | ค่าที่ใช้ได้                                | ค่าเริ่มต้น            |
| --------------------- | -------------------------------------- | ------------------ |
| `browser`             | ดู [browser](#browser)                  | เลือกให้อัตโนมัติ       |
| `timeout`             | เวลาต่อ step เช่น `5s`                   | `10s`              |
| `retries`             | จำนวนเต็มตั้งแต่ 0                         | `0`                |
| `capture.screenshots` | `off`, `every-step`, `on-failure`      | `on-failure`       |
| `capture.video`       | `off`, `always`, `on-failure`          | `on-failure`       |
| `capture.resolution`  | เลขคู่เช่น `1280x720` หรือ `window`        | `1280x720`         |
| `capture.frameRate`   | 1 ถึง 60                                | `25`               |
| `capture.fullPage`    | `true`, `false`                        | `false`            |
| `network`             | `true`, `false`                        | `true`             |
| `storage`             | `true`, `false`                        | `true`             |
| `keepSession`         | `false` หรือรายการชื่อ flow เช่น `[login]` | `[]`               |
| `resultsDir`          | path จากราก project                    | `probevia-results` |
| `keepRuns`            | จำนวนการ run ล่าสุดที่เก็บไว้ ตั้งแต่ 1         | `50`               |

`keepSession` อธิบายไว้ใน [reusable steps](reusable-steps.md#login-ครั้งเดียวต่อการ-run)

ลำดับความสำคัญ: flag ของ CLI, `settings` ของ environment, `settings` ของ project แล้วจึงค่าเริ่มต้น

### browser

ใส่ได้ `chrome`, `msedge`, `chromium`, `firefox` และ `webkit`

- **ไม่ใส่:** ใช้ Chrome ที่ลงในเครื่อง ถ้าไม่มีใช้ Edge ถ้าไม่มีทั้งคู่ใช้ Chromium ที่ดาวน์โหลดไว้ คนในทีมจึง run project เดียวกันได้โดยไม่ต้องลง browser เพิ่ม แต่รุ่นของ browser อาจต่างกัน รุ่นที่ใช้จริงอยู่ใน report และ `results.json`
- **เรื่องเวลา:** Chrome ที่ลงในเครื่องเปิดช้ากว่า Chromium ที่ดาวน์โหลด บน Windows ของ GitHub test ชุดเดียวกันใช้ราว 17 วินาทีใน Chromium และ 51 ถึง 57 วินาทีใน Chrome ถ้า run บน CI ให้ลงและระบุ `chromium`
- **`chrome` และ `msedge`:** ใช้โปรแกรมที่ลงในเครื่อง Probevia ไม่ดาวน์โหลดให้ เปิดด้วย profile ว่างเสมอ จึงไม่แตะ bookmark และ login ของคุณ
- **`chromium`, `firefox` และ `webkit`:** รุ่นที่ Playwright กำหนด ดาวน์โหลดจากหน้าตั้งค่าของแอป หรือด้วย `probevia install-browsers` ลงเฉพาะตัวที่ใช้ได้
- **`webkit` ไม่ใช่ Safari:** เป็น WebKit ที่ Playwright สร้าง ใกล้เคียง Safari แต่ผลอาจต่างกันได้ บน macOS 14 Playwright หยุดอัปเดต WebKit แล้ว จึงได้รุ่นเก่ากว่าบนระบบอื่น

`browsers` ใน test file ใช้แทน `browser` ของ settings เฉพาะ test นั้น แต่ `--browser` ทับทั้งสองอย่าง

`--video off|always|on-failure` ใช้แทน `capture.video` เฉพาะการ run นั้น ผลของ `capture`, `network` และ `storage` อยู่ใน [ผลการ run](report.md#video)

## ค่าลับ

ใส่ใน `.env` หรือ `.env.<env>` ซึ่งไม่เข้า git แล้วเรียกด้วย `"${env.NAME}"` ถ้ามีทั้งสองไฟล์ ใช้ค่าจาก `.env.<env>` แอปเขียนไฟล์เหล่านี้ให้เมื่อติ๊ก "ค่าลับ" ในหน้าตั้งค่า Probevia แทนค่าจากไฟล์เหล่านี้ด้วย `••••` ทุกครั้งที่พิมพ์ ยกเว้นค่าสั้นกว่า 4 ตัวอักษรที่ชื่อไม่ได้บอกว่าเป็นค่าลับ และเตือนเมื่อเจอค่าที่ดูเป็นค่าลับใน config

## mockvia

ให้ test ใช้ response จาก Mockvia แทน API จริง ทุก field อยู่ใน [mock API จาก Mockvia](mockvia.md)

```yaml
mockvia:
  intercept:
    - https://api.example.com/**
```

## mcp

```yaml
mcp:
  enabled: true
  allowlist:
    - shop.example.com
    - localhost:3000
    - "*.staging.example.com"
  allowAddTargets: false
```

- **`enabled`:** `false` ให้ MCP server ไม่ทำตามคำสั่งของ AI ใน project นี้ ค่าเริ่มต้นคือ `true` แก้แล้วมีผลกับคำสั่งถัดไปทันที
- **`allowlist`:** โดเมนที่ AI เปิดได้ ไม่ใส่จะเป็นโดเมนของเว็บเป้าหมายใน environment ที่ใช้ ถ้าใส่จะใช้เฉพาะรายการนี้ ไม่ใส่ port คือทุก port ส่วน `*.` คือ subdomain ทั้งหมดแต่ไม่รวมโดเมนหลัก
- **`allowAddTargets`:** `true` ให้เว็บที่ AI เพิ่มด้วย `add_target` เปิดได้ทันที ค่าเริ่มต้นคือ `false`
