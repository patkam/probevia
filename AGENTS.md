# แนวทางการพัฒนา Probevia

- เวอร์ชันแรก test เว็บอย่างเดียว ไม่มีบัญชีผู้ใช้ และไม่ส่งข้อมูลออกนอกเครื่อง
- `packages/schema` เป็นแหล่งเดียวของ type ของ test file และ config
- `packages/core` ไม่ผูกกับ Playwright ตัวสั่ง browser ต่อผ่าน interface `Driver`
- CLI, แอป และ MCP เรียก logic จาก `packages/core` ห้ามเขียนการ run ซ้ำ
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทย และ error ของไฟล์ต้องชี้บรรทัด
- ห้ามพิมพ์ค่าลับ ให้ผ่าน `SecretRegistry` ก่อนออก log หรือ report
- ห้ามเขียน comment ในโค้ดและไฟล์ตั้งค่า ให้ชื่อและการทดสอบอธิบายเจตนาแทน ยกเว้น directive ที่เครื่องมือต้องใช้
- ทุกการแก้พฤติกรรมต้องมีเทสต์ coverage ของแต่ละ package ต้องไม่ต่ำกว่า 95%
- ข้อความในแอปอยู่ใน `apps/desktop/src/i18n` ทั้งไทยและอังกฤษ ข้อความใหม่ใน schema, core หรือ driver-web ต้องมีคำแปลใน `packages/messages/src/english.ts`
- เว็บไซต์และ Docs อยู่ใน `apps/web` และ `apps/docs` วิธีแก้เนื้อหาอยู่ใน [docs/website.md](docs/website.md) ถ้าเพิ่มหรือเปลี่ยนความสามารถที่ผู้ใช้เห็น ให้แก้ Docs ทั้งสองภาษาด้วย
- ไม่อ้างว่าทดสอบบนระบบที่ยังไม่ได้ลองจริง
- โค้ดใน README ที่มี path ต่อท้ายชื่อภาษาต้องตรงกับไฟล์นั้น และ `README.md` กับ `README.th.md` ต้องมีเนื้อหาเดียวกัน `pnpm lint` ตรวจโค้ดและลิงก์ให้

## คำสั่งตรวจสอบ

```sh
pnpm lint
pnpm build
pnpm probevia install-browsers chromium
pnpm typecheck
pnpm test
```
