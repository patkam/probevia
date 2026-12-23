# ADR 0001: monorepo ด้วย pnpm workspaces และ Turborepo

สถานะ: ยอมรับ 2026-12-23

## บริบท

แอป, CLI และ MCP server ต้องใช้ test file, config และ runner ชุดเดียวกัน เวอร์ชัน 2 จะเพิ่มตัวสั่งแอป desktop

## การตัดสินใจ

- เก็บทุกส่วนใน repo เดียว: `apps/desktop`, `apps/engine-host` และ `packages/` schema, core, driver-web, reporter, protocol, cli, mcp
- `packages/schema` เป็นแหล่งเดียวของ type และสร้าง JSON Schema จาก zod
- `packages/core` รู้จักแค่ interface `Driver` ไม่รู้จัก Playwright
- ใช้ TypeScript 6 เหมือน pastevia
- สร้าง JSON Schema ด้วย `z.toJSONSchema` ของ zod 4 แทน `zod-to-json-schema`

## ผลที่ตามมา

- เปลี่ยนรูปแบบไฟล์ที่เดียวแล้ว TypeScript เตือนทุกส่วนที่ใช้
- `pnpm build` สร้างเฉพาะหน้าเว็บของแอป จึงไม่ต้องมี Rust การสร้างตัวแอปใช้ `pnpm tauri build` ดู [ADR 0002](0002-desktop-app.md)
- ทุก package ตั้ง `private: true` จนกว่าจะตัดสินใจเรื่อง publish ลง npm
