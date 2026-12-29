# Probevia

[English](README.md) · **ไทย**

Probevia ทดสอบเว็บแบบอัตโนมัติบน Chrome, Edge, Chromium, Firefox และ WebKit test หนึ่งตัวคือไฟล์ YAML สั้นๆ และทุกครั้งที่ run จะได้ report ที่มีภาพ video network และ storage ทุกอย่างอยู่บนเครื่องของคุณ ไม่มีบัญชีผู้ใช้และไม่ส่งข้อมูลออก

มีสามทางเข้าบน engine และ test file ชุดเดียวกัน

| สำหรับ         | ใช้                                                               | สถานะ   |
| ------------- | ---------------------------------------------------------------- | ------- |
| นักพัฒนา        | CLI: `probevia run` กับ test แบบ YAML หรือ TypeScript              | ใช้ได้แล้ว |
| AI            | [MCP server](docs/mcp.md) ให้ AI run test และร่าง test ใหม่ให้คนตรวจ | ใช้ได้แล้ว |
| QA ที่ไม่เขียนโค้ด | แอปบน Windows และ macOS ที่สร้าง test ด้วยการ record                 | ใช้ได้แล้ว |

![หน้าแก้ step ของแอป desktop](docs/images/app-th.png)

![report ของการ run ที่มี test พังหนึ่งจากสามตัว](docs/images/report-th.png)

## ติดตั้ง

Windows เปิด PowerShell แล้ว run

```powershell
irm https://raw.githubusercontent.com/patkam/probevia/main/install.ps1 | iex
```

macOS 14 (Sonoma) ขึ้นไป ทั้ง Apple silicon และ Intel และ Linux

```sh
curl -fsSL https://raw.githubusercontent.com/patkam/probevia/main/install.sh | sh
```

สคริปต์ไม่ต้องใช้สิทธิ์ผู้ดูแลเครื่อง ถ้าไม่มี Node.js จะดาวน์โหลดให้ แล้ว build Probevia จาก repo นี้ เพิ่มคำสั่ง `probevia` ใน PATH test ใช้ Chrome หรือ Edge ที่มีอยู่แล้ว ถ้าไม่มีทั้งคู่สคริปต์จะลง Chromium ให้ ถ้าดาวน์โหลด browser ไม่สำเร็จ Probevia ก็ยังติดตั้งแล้ว และสคริปต์บอกท้ายสุดว่าลง browser ทีหลังอย่างไร run ซ้ำเพื่ออัปเดต [รายละเอียดและวิธีถอนการติดตั้ง](docs/install.md)

แอปเป็นไฟล์เดียวที่มีทุกอย่างครบ ดาวน์โหลดจาก [Releases](https://github.com/patkam/probevia/releases) ถ้ายังไม่มีไฟล์สำหรับเครื่องของคุณ ให้ดาวน์โหลดรุ่นล่าสุดจาก artifact ใน [workflow installer](https://github.com/patkam/probevia/actions/workflows/installer.yml) ซึ่งต้องมีบัญชี GitHub ไฟล์ยังไม่ได้ sign ด้วยใบรับรองแบบเสียเงิน ทั้งสองระบบจึงเตือนตอนเปิดครั้งแรก

- **Windows 10 และ 11:** ไฟล์ `.msi` ซึ่งเพิ่มคำสั่ง `probevia` ให้ด้วย เมื่อ Windows เตือน ให้กด **More info** แล้วกด **Run anyway** [รายละเอียดของแอปบน Windows](docs/install.md#แอปบน-windows)
- **macOS 14 ขึ้นไป:** `aarch64.dmg` สำหรับ Apple silicon และ `x64.dmg` สำหรับ Intel ลาก Probevia ไปที่ Applications แล้วเปิด เมื่อ macOS ไม่ยอมเปิด ให้ไปที่ System Settings > Privacy & Security แล้วกด **Open Anyway** [รายละเอียดของแอปบน macOS](docs/install.md#แอปบน-macos)

Probevia ยังไม่อยู่บน npm เมื่อเผยแพร่แล้ว คนที่มี Node.js อยู่แล้วจะใช้ `npm i -g probevia` ได้

## Quick start

เปิด terminal ใหม่ แล้วสร้าง project ตัวอย่างนี้ใช้เว็บฝึกของ Playwright ที่เปิดให้ทุกคนใช้ ลองแล้วค่อยเปลี่ยนเป็น URL ของเว็บคุณ

```sh
probevia init my-tests --url https://demo.playwright.dev
cd my-tests
```

`init` สร้าง `probevia.config.yaml`, test ที่เปิดหน้าแรก และตัวอย่างการ login ต่อไปเพิ่ม test ของคุณเอง บันทึกไฟล์นี้เป็น `tests/first.probe.yaml`

```yaml examples/quick-start/tests/first.probe.yaml
name: Add a task to the list
tags: [smoke]
steps:
  - goto: /todomvc/
  - type: { into: { placeholder: "What needs to be done?" }, text: Buy milk }
  - press: Enter
  - expect: { testId: todo-title, text: Buy milk }
  - screenshot: after adding the task
```

run แล้วดู browser ทำงานไปด้วย

```sh
probevia run tests/first.probe.yaml --headed
```

จะเห็นผลทีละ step บรรทัดสุดท้ายคือ path ของ `report.html` เปิดด้วย browser ไหนก็ได้ ถ้าไม่ใส่ `--headed` จะไม่มีหน้าต่างขึ้นมา ส่วน `probevia run` เฉยๆ run ทุก test ใน `tests/`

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
- [ข้อมูลที่ใช้ได้ครั้งเดียว เช่น coupon code](docs/data-pool.md)
- [mock API จาก Mockvia](docs/mockvia.md)
- [test ที่เขียนเป็น TypeScript](docs/typescript.md)
- [settings, environment และค่าลับของ project](docs/config.md)
- [report, ภาพ, video และ network](docs/report.md)

## run

Probevia run บนเครื่องของคุณเป็นหลัก

| ต้องการ                          | ใช้                                                               |
| ------------------------------- | ---------------------------------------------------------------- |
| เลือก test                       | `probevia run tests/cart`, `--tag smoke` หรือ `--grep "ค้นหา"`     |
| เลือก environment                | `probevia run --env staging`                                     |
| ใช้ Chromium, Firefox และ WebKit | `probevia install-browsers all` แล้ว `probevia run --browser all` |
| run test ที่พังซ้ำ                  | `probevia run --retries 2`                                       |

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
pnpm probevia install-browsers auto
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm tauri dev` เปิดแอป desktop ต้องมี Rust ด้วย ดู[คู่มือแอป](docs/desktop-app.md)

`pnpm probevia` ใช้ CLI ที่เพิ่ง build ก่อนแก้เรื่องใหญ่ อ่าน[แนวทางการพัฒนา](AGENTS.md)กับ[การตัดสินใจด้านโครงสร้าง](docs/adr) และเปิด issue คุยกันก่อน

## License

[MIT](LICENSE) ส่วน font Kanit ใช้ [SIL Open Font License](packages/fonts/files/OFL.txt)
