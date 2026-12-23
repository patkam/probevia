# แอป desktop

แอปใช้ project, test file และตัว run ชุดเดียวกับ CLI แก้ไฟล์ในโปรแกรมอื่นแล้วแอปอ่านค่าใหม่เอง

## ทำอะไรได้แล้ว

- สร้าง project ทีละขั้น หรือเปิดโฟลเดอร์ที่มี `probevia.config.yaml`
- สลับ project และเอาออกจากรายการโดยไม่ลบไฟล์
- ค้นหาและกรอง test แก้ tag และจัด test เป็นชุด ชุดคือโฟลเดอร์ย่อยใน `tests/`
- run ใน environment ที่เลือก และดูผลของแต่ละ step ระหว่าง run
- แก้เว็บเป้าหมาย environment ตัวแปร browser เวลารอ และจำนวนครั้งที่ run ซ้ำ แอปบันทึกลง `probevia.config.yaml` และเก็บ comment เดิมไว้
- ใช้ภาษาไทยหรืออังกฤษ report ที่แอปสร้างเปิดในภาษาเดียวกับแอป

การ record, การแก้ step และหน้าจัดการ reusable steps ยังไม่มีในแอป

## ค่าลับ

ใส่ใน `.env` หรือ `.env.ชื่อ environment` แอปบอกแค่ว่าใส่ค่าแล้วหรือยัง ไม่แสดงค่า และไม่ยอมบันทึกค่าลับลง config

## Test ที่มีคำสั่ง shell

แอปเตือนเมื่อเปิด และถามก่อน run เพราะคำสั่งทำได้ทุกอย่างที่บัญชีของคุณทำได้

## เปิดจาก source

ต้องมี Node.js และ pnpm ตาม [README](../README.th.md) กับ [Rust](https://rustup.rs) 1.94 ขึ้นไป บน Windows ต้องมี Visual Studio Build Tools ที่เลือก Desktop development with C++ บน macOS ต้องมี Xcode Command Line Tools

```sh
pnpm install
pnpm tauri dev
```

`pnpm tauri build` สร้างตัวติดตั้งใน `apps/desktop/src-tauri/target/release/bundle` ไฟล์ยังไม่ได้ sign Windows จึงอาจเตือนตอนเปิด
