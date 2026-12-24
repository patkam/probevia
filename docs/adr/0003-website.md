# ADR 0003: เว็บไซต์และ docs เป็น Next.js แบบ static แยกสอง app

สถานะ: ยอมรับ 2026-12-24

## บริบท

v1 ต้องมีเว็บหลัก (landing page, Download, Changelog) และ docs สองภาษา ไม่มี login และ database docs deploy แยกจากเว็บหลักบน subdomain ของตัวเอง หน้าตาต้องตรงกับ prototype เว็บวันที่ 23 ธ.ค. 2026

## การตัดสินใจ

- `apps/web` และ `apps/docs` เป็น Next.js App Router แบบ `output: "export"` ทุกหน้าเป็น HTML ตอน build ไม่มี server
- `packages/ui` เก็บ CSS และส่วนที่ใช้ร่วมกัน: หัวเว็บ ท้ายเว็บ ปุ่มคัดลอก ภาพวาดหน้าจอแอป และการเลือกภาษา CSS ย้ายมาจาก prototype ตรงๆ ยังไม่ใช้ shadcn/ui เพราะหน้าเว็บมีแต่ลิงก์ ปุ่ม และช่องค้นหา
- ภาษาอยู่ใน path `/th/` และ `/en/` หน้า `/` เลือกตามภาษาที่เคยเลือกใน localStorage (`pv-lang`) หรือภาษาของ browser ข้อความเก็บเป็น object ที่ TypeScript บังคับให้สองภาษามี key เดียวกัน แทน `next-intl` เพราะ static export ไม่ใช้ middleware และข้อความยังไม่มาก
- ลิงก์ระหว่างเว็บหลักกับ docs ใส่ภาษาใน path เสมอ ภาษาจึงตามไปด้วยแม้ localStorage แยกตามโดเมน
- docs เขียนเป็น MDX ใน `apps/docs/content/<ภาษา>/` ด้วย `@next/mdx` และ component ของเราเอง แทน Fumadocs เพื่อให้หน้าตาตรง prototype ค้นหาด้วย index ที่สร้างตอน build ในหน้าเว็บเอง ไม่ใช้บริการภายนอก
- หน้า Download และ Changelog อ่าน GitHub Releases ตอน build ส่วนภาษาอังกฤษของ release notes อยู่หลังหัวข้อ `## English` ถ้าไม่มีหัวข้อนี้ใช้ข้อความเดียวกันทั้งสองภาษา
- font โหลดจาก `@fontsource` ไปกับเว็บ ไม่เรียก Google Fonts ไม่มี analytics และ cookie

## ผลที่ตามมา

- build บน Vercel (`VERCEL` ถูกตั้ง) จะพังถ้าอ่าน GitHub Releases ไม่ได้ build ที่อื่นแค่เตือน ตั้ง `GITHUB_TOKEN` ถ้าโดนจำกัดจำนวนครั้ง
- ยังไม่มี release หน้า Download และ Changelog จึงบอกว่ายังไม่มีรุ่นที่ออก ตอน `pnpm dev` หรือตั้ง `PROBEVIA_SAMPLE_RELEASES=1` จะเห็นข้อมูลตัวอย่างพร้อมป้ายว่าเป็นตัวอย่าง
- ตั้ง `NEXT_PUBLIC_WEB_URL` และ `NEXT_PUBLIC_DOCS_URL` ตอน build ให้สองเว็บลิงก์หากัน ค่าเริ่มต้นคือ `http://localhost:3000` และ `http://localhost:3001`
- รันในเครื่องด้วย `pnpm --filter @probevia/web dev` และ `pnpm --filter @probevia/docs dev` หรือ build แล้วเปิดไฟล์ใน `out/` ด้วย `pnpm --filter @probevia/web start`
