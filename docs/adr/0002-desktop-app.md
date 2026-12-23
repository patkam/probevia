# ADR 0002: แอป desktop คุยกับ engine ผ่าน WebSocket ในเครื่อง

สถานะ: ยอมรับ 2026-12-23

## บริบท

แอปเป็น Tauri แต่ตัว run ใช้ Playwright ซึ่งต้องมี Node และห้ามเขียนการ run ซ้ำ

## การตัดสินใจ

- `apps/engine-host` เป็น process ของ Node ที่เรียก `packages/core` ตัวเดียวกับ CLI แอปแนบ Node มาเป็น sidecar ผู้ใช้จึงไม่ต้องติดตั้ง Node
- แอปสุ่ม token ใหม่ทุกครั้งแล้วส่งผ่าน environment variable engine-host ฟังที่ 127.0.0.1 บน port ที่ว่าง และพิมพ์ port หนึ่งบรรทัดใน stdout
- หน้าเว็บของแอปต่อ WebSocket เองด้วย JSON-RPC และส่ง token เป็น subprotocol ข้อความทุกแบบอยู่ใน `packages/protocol`
- engine-host จบเมื่อ stdin ปิด browser จึงปิดตามแม้แอปถูกบังคับปิด
- engine-host แก้ config ทีละคำขอ เพื่อไม่ให้การบันทึกที่มาพร้อมกันทับกัน
- error จาก engine เป็นภาษาไทยเหมือน CLI พร้อม key ที่ `packages/messages` ใช้แปลเป็นอังกฤษ

## ผลที่ตามมา

- ไฟล์ติดตั้งใหญ่ขึ้นเพราะมี Node และ ffmpeg
- หน้าเว็บของแอปทดสอบกับ engine-host จริงได้โดยไม่ต้องมี Rust
