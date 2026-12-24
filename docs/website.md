# เว็บไซต์และ Docs

`apps/web` คือหน้าแรก Download และ Changelog ส่วน `apps/docs` คือคู่มือ เหตุผลของการออกแบบอยู่ใน [ADR 0003](adr/0003-website.md)

## เปิดในเครื่อง

```sh
pnpm install
pnpm build
pnpm --filter @probevia/web dev
pnpm --filter @probevia/docs dev
```

เว็บไซต์อยู่ที่ `http://localhost:3000` และ Docs อยู่ที่ `http://localhost:3001`

## แก้เนื้อหา

- **เว็บไซต์:** ข้อความอยู่ใน `apps/web/src/messages/th` และ `en`
- **Docs:** หน้าอยู่ใน `apps/docs/content/docs/th` และ `en` ต้องมีครบทั้งสองภาษาและโครงเหมือนกัน เพิ่มหน้าใหม่ใน `apps/docs/src/pages.ts`
- **คำศัพท์:** อยู่ใน `glossary.json` ของแต่ละภาษา คำในหน้าของ QA ลิงก์ไปคำศัพท์ให้เอง
- **หน้าของ QA:** ทุกขั้นต้องมีภาพ และห้ามมี YAML หรือคำสั่ง terminal test ตรวจให้
- **ตัวอย่าง:** แก้ใน `examples/guide` test ของ CLI รันทุกไฟล์กับร้านตัวอย่าง
- **หน้าอ้างอิง:** แก้คำอธิบายที่ schema, CLI หรือ MCP แล้วเพิ่มคำแปลใน `apps/docs/src/reference/english.json`

release notes เขียนภาษาไทยก่อน แล้วตามด้วยหัวข้อ `## English` หน้า Changelog แสดงตามภาษาของผู้ชม

## Deploy บน Vercel

มีสอง project จาก repo เดียวกัน คือ `probevia` (Root Directory `apps/web`, <https://probevia.vercel.app>) และ `probevia-docs` (`apps/docs`, <https://probevia-docs.vercel.app>) ค่าที่เหลืออยู่ใน `vercel.json` ทุกครั้งที่ merge เข้า `main` เว็บอัปเดตเอง

| ค่า                             | ใส่ที่                       | ความหมาย                               |
| ------------------------------ | ------------------------- | -------------------------------------- |
| `NEXT_PUBLIC_WEB_URL`          | ทั้งสอง project             | ที่อยู่ของเว็บไซต์ เช่น `https://...`         |
| `NEXT_PUBLIC_DOCS_URL`         | ทั้งสอง project             | ที่อยู่ของ Docs                            |
| `ENABLE_EXPERIMENTAL_COREPACK` | ทั้งสอง project             | ใส่ `1` ให้ Vercel ใช้ pnpm รุ่นเดียวกับ repo |
| `GITHUB_TOKEN`                 | project ของ `apps/web`    | ไม่บังคับ ใช้เมื่อติด rate limit ของ GitHub   |
| `WEB_DEPLOY_HOOK`              | secret ของ GitHub Actions | URL ของ Deploy Hook ของ `apps/web`     |

Vercel ข้ามการ build เมื่อไม่มีไฟล์ที่เกี่ยวข้องเปลี่ยน ถ้าไม่ได้ตั้ง `WEB_DEPLOY_HOOK` ต้องกด Redeploy เองหลังออกรุ่นใหม่
