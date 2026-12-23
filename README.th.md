# Probevia

[English](README.md) · **ไทย**

Probevia ทดสอบเว็บแบบอัตโนมัติบน Chromium, Firefox และ WebKit test หนึ่งตัวคือไฟล์ YAML สั้นๆ และทุกครั้งที่ run จะได้ report ที่มีภาพ video network และ storage ทุกอย่างอยู่บนเครื่องของคุณ ไม่มีบัญชีผู้ใช้และไม่ส่งข้อมูลออก

มีสามทางเข้าบน engine และ test file ชุดเดียวกัน

| สำหรับ         | ใช้                                                  | สถานะ         |
| ------------- | --------------------------------------------------- | ------------- |
| นักพัฒนา        | CLI: `probevia run` กับ test แบบ YAML หรือ TypeScript | ใช้ได้แล้ว       |
| AI            | MCP server ให้ AI run test และร่าง test ใหม่ให้คนตรวจ   | กำลังสร้าง      |
| QA ที่ไม่เขียนโค้ด | แอปบน Windows และ macOS ที่สร้าง test ด้วยการ record    | อยู่ในแผนของ v1 |

![report ของการ run ที่มี test พังหนึ่งจากสามตัว](docs/images/report-th.png)

## ติดตั้ง

Windows เปิด PowerShell แล้ว run

```powershell
irm https://raw.githubusercontent.com/patkam/probevia/main/install.ps1 | iex
```

macOS

```sh
curl -fsSL https://raw.githubusercontent.com/patkam/probevia/main/install.sh | sh
```

สคริปต์ไม่ต้องใช้สิทธิ์ผู้ดูแลเครื่อง ถ้าไม่มี Node.js จะดาวน์โหลดให้ แล้ว build Probevia จาก repo นี้ เพิ่มคำสั่ง `probevia` ใน PATH และลง Chromium run ซ้ำเพื่ออัปเดต [รายละเอียดและวิธีถอนการติดตั้ง](docs/install.md)

Probevia ยังไม่อยู่บน npm เมื่อเผยแพร่แล้ว คนที่มี Node.js อยู่แล้วจะใช้ `npm i -g probevia` ได้

## Quick start

เปิด terminal ใหม่ แล้วสร้าง project ของเว็บที่จะทดสอบ

```sh
probevia init my-shop --url https://example.com
cd my-shop
probevia run
```

`init` สร้าง `probevia.config.yaml`, test แรก และตัวอย่างการ login ส่วน `run` เปิดเว็บใน Chromium แบบไม่มีหน้าต่างและบอกผลทีละ step exit code 0 คือผ่านทุก test

ต่อไปเขียน test ของคุณเอง บันทึกไฟล์นี้เป็น `tests/first.probe.yaml`

```yaml examples/quick-start/tests/first.probe.yaml
name: The home page says what the site is
tags: [smoke]
steps:
  - goto: /
  - expect: { css: h1, text: Example Domain }
  - screenshot: home page
```

run เฉพาะไฟล์นี้ และเปิดหน้าต่าง browser ให้ดูด้วย

```sh
probevia run tests/first.probe.yaml --headed
```

บรรทัดสุดท้ายคือ path ของ `report.html` เปิดด้วย browser ไหนก็ได้

## เขียน test

ตัวอย่างที่ยาวขึ้น จาก[ร้านตัวอย่าง](examples/demo-shop)ใน repo นี้

```yaml examples/demo-shop/tests/product-english.probe.yaml
name: Open a product in English
tags: [product, english]
target: shop-web
steps:
  - goto: /en
  - type: { into: { placeholder: Search products }, text: speaker }
  - click: { role: button, name: Search }
  - click: { role: link, name: Portable speaker }
  - expect: { css: h2, text: Portable speaker }
  - expect: { testId: price, text: 890 THB }
  - click: { role: button, name: Add to cart }
  - expect: { role: status, text: Sold out }
```

- [step, locator และการตรวจทุกแบบ](docs/test-file.md)
- [step ที่หลาย test ใช้ร่วมกัน เช่น login](docs/reusable-steps.md)
- [test ที่เขียนเป็น TypeScript](docs/typescript.md)
- [settings, environment และค่าลับของ project](docs/config.md)
- [report, ภาพ, video และ network](docs/report.md)

## run

Probevia run บนเครื่องของคุณเป็นหลัก

| ต้องการ           | ใช้                                                               |
| ---------------- | ---------------------------------------------------------------- |
| เลือก test        | `probevia run tests/cart`, `--tag smoke` หรือ `--grep "ค้นหา"`     |
| เลือก environment | `probevia run --env staging`                                     |
| ใช้ทุก browser     | `probevia install-browsers all` แล้ว `probevia run --browser all` |
| run test ที่พังซ้ำ   | `probevia run --retries 2`                                       |

| exit code | ความหมาย                                           |
| --------- | -------------------------------------------------- |
| 0         | ผ่านทุก test                                         |
| 1         | มี test พัง                                          |
| 2         | config, test file หรือคำสั่งผิด หรือไม่มี test ที่ตรงเงื่อนไข |

## ใช้กับ CI

CI เป็นทางเลือก และ Probevia ไม่ผูกกับ CI ตัวใด มีผลเป็น JUnit XML และไม่ต้องมีหน้าจอ ดูตัวอย่างของ [GitHub Actions](examples/ci/github-actions.yml), [GitLab CI](examples/ci/gitlab-ci.yml) และ [Jenkins](examples/ci/Jenkinsfile) พร้อม[คู่มือสั้นๆ](docs/ci.md)

## ร่วมพัฒนา

ต้องมี Node.js LTS และ pnpm รุ่นตาม `packageManager` ใน `package.json`

```sh
pnpm install
pnpm build
pnpm probevia install-browsers chromium
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm probevia` ใช้ CLI ที่เพิ่ง build ก่อนแก้เรื่องใหญ่ อ่าน[แนวทางการพัฒนา](AGENTS.md)กับ[การตัดสินใจด้านโครงสร้าง](docs/adr) และเปิด issue คุยกันก่อน

## License

[MIT](LICENSE)
