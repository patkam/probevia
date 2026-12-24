# ADR 0003: เว็บไซต์และ Docs เป็นหน้า static สองชุดใน repo เดียวกัน

สถานะ: ยอมรับ 2026-12-24

## บริบท

เว็บไซต์และ Docs ต้องมีทั้งไทยและอังกฤษ แยกกัน deploy และหน้าอ้างอิงต้องไม่ล้าหลังโค้ด

## การตัดสินใจ

- `apps/web` และ `apps/docs` ใช้ Next.js แบบ `output: "export"` จึงได้ไฟล์ static ที่วางบนบริการไหนก็ได้ สี header footer และการสลับภาษาอยู่ใน `packages/ui`
- `apps/web` ใช้ next-intl ส่วน `apps/docs` เก็บเนื้อหาเป็น MDX แยกตามภาษา
- ไม่ใช้ Fumadocs เพราะต้องแทน layout ให้ตรงกับ prototype และแทนการค้นหา ซึ่งต้องค้นคำไทยที่ไม่เว้นวรรคได้ เหลือส่วนที่ได้ใช้น้อย จึงใช้ `@mdx-js/mdx` กับการค้นหาข้อความที่สร้างตอน build
- หน้า Download และ Changelog อ่าน GitHub Releases ตอน build เมื่อออกรุ่นใหม่ workflow `website` สั่ง build ใหม่ ผู้ชมจึงไม่ต้องเรียก GitHub และไม่ติด rate limit
- หน้าอ้างอิงสร้างจาก JSON Schema, คำสั่งของ CLI และ tool ของ MCP server ทุกครั้งที่ build ข้อความที่ยังไม่มีคำแปลทำให้ build พัง
- ตัวอย่างใน Docs อ่านจาก `examples/` ซึ่งรันจริงใน CI
- ภาษาที่เลือกอยู่ใน localStorage ลิงก์ข้ามระหว่างสองเว็บส่งภาษาด้วย `?lang=` เพราะคนละโดเมนใช้ localStorage ร่วมกันไม่ได้

## ผลที่ตามมา

- `pnpm build` และ `pnpm test` ช้าลงเพราะมี Next.js สองตัว สคริปต์ติดตั้ง CLI จึงลงเฉพาะ package ที่ CLI ใช้
- ภาพหน้าจอใน `apps/docs/public/screens` ต้องถ่ายใหม่เมื่อหน้าตาแอปเปลี่ยน
