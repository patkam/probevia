# Probevia

Probevia ทดสอบเว็บแบบอัตโนมัติ มีสามทางเข้าบน engine และ test file ชุดเดียวกัน

- **แอปสำหรับ QA:** สร้าง test ด้วยการ record ไม่ต้องเขียนโค้ด
- **CLI สำหรับนักพัฒนา:** `probevia run` กับไฟล์ YAML หรือ TypeScript
- **MCP server สำหรับ AI:** ให้ AI สั่งเว็บและร่าง test ให้คนตรวจ

> สถานะ: กำลังสร้างเวอร์ชันแรก ตอนนี้ `probevia run` เปิด browser บอกผลทีละ step และเขียน report HTML กับ JUnit XML ได้ พร้อม video, network และ storage ของแต่ละ test ยังไม่มีหน้าจอแอป

## เริ่มพัฒนา

ต้องมี Node.js LTS และ pnpm เวอร์ชันตาม `packageManager` ใน `package.json`

```sh
pnpm install
pnpm build
pnpm probevia install-browsers chromium
pnpm test
```

ลอง CLI จาก repo

```sh
pnpm probevia init my-shop --url https://example.com
pnpm probevia run my-shop/tests --config my-shop/probevia.config.yaml
```

| exit code | ความหมาย                                           |
| --------- | -------------------------------------------------- |
| 0         | ผ่านทั้งหมด                                           |
| 1         | มี test พัง หรือยกเลิก `init`                          |
| 2         | config, test file หรือคำสั่งผิด หรือไม่มี test ที่ตรงเงื่อนไข |
| 3         | ยังไม่ได้ run เพราะ CLI ไม่ได้ต่อตัวสั่ง browser            |

## เอกสาร

- [รูปแบบ test file](docs/test-file.md)
- [test ที่เขียนเป็น TypeScript](docs/typescript.md)
- [รูปแบบ config ของ project](docs/config.md)
- [ผลการ run, report และ CI](docs/report.md)
- [reusable steps](docs/reusable-steps.md)
- [ร้านตัวอย่างที่ run ได้จริง](examples/demo-shop)
- [ตัวอย่างรูปแบบไฟล์ครบทุก step](examples/shop)
- [การตัดสินใจด้านโครงสร้าง](docs/adr)
- [แนวทางการพัฒนา](AGENTS.md)

## License

[MIT](LICENSE)
