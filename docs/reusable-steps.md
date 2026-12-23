# Reusable steps

ชุด step ที่หลาย test ใช้ร่วมกัน เขียนครั้งเดียวใน `flows/` ที่ราก project แล้วเรียกด้วย `use` แก้ไฟล์เดียว ทุก test เปลี่ยนตาม

```yaml
name: เข้าสู่ระบบ
params:
  email: qa@example.com
  password:
steps:
  - goto: /login
  - type: { into: { label: "อีเมล" }, text: "${email}" }
  - type: { into: { label: "รหัสผ่าน" }, text: "${password}" }
  - click: { role: button, name: "เข้าสู่ระบบ" }
```

ไฟล์นี้คือ `flows/login.flow.yaml` เรียกจาก test แบบนี้

```yaml
steps:
  - use: login
    with:
      password: ${env.QA_PASSWORD}
  - goto: /account
```

- **ชื่อที่ใช้เรียก:** ชื่อไฟล์ไม่รวม `.flow.yaml` ถ้าอยู่ในโฟลเดอร์ย่อยให้ใส่ด้วย เช่น `use: admin/login` ส่วน `name` ใช้แสดงผล
- **`params`:** ค่าที่ flow รับ ใส่ค่าเริ่มต้นได้ ถ้าเว้นว่าง ผู้เรียกต้องส่งด้วย `with` ค่าที่ขาดหรือชื่อที่ flow ไม่รู้จักเป็น error ก่อน run
- **variable:** ใน flow `${name}` มาจาก `params` ก่อน แล้วจึง `variables` ของ test และของ environment flow ที่ถูกเรียกต่อไม่เห็น `params` ของ flow ที่เรียก ต้องส่งต่อด้วย `with`
- **เรียกต่อกัน:** flow เรียก flow อื่นได้ แต่เรียกวนกลับไม่ได้ error จะบอกเส้นทาง เช่น `login → setup → login`
- **`timeout`:** ถ้าใส่ที่ `use` จะเป็นเวลาต่อ step ของ step ข้างในที่ไม่ได้ตั้งเอง

ถ้า step ใน flow พัง ผลการ run ชี้บรรทัดในไฟล์ flow และบอกบรรทัดใน test ที่เรียก

## login ครั้งเดียวต่อการ run

ใส่ `keepSession: true` ในไฟล์ flow test แรกที่ใช้ flow จะ login จริง test ต่อไปข้าม step ของ flow แล้วเริ่มจากหน้าสุดท้ายของ flow ด้วย cookie, localStorage, sessionStorage และ IndexedDB ที่เก็บไว้

```yaml
name: เข้าสู่ระบบ
keepSession: true
steps:
  - goto: /login
  - click: { role: button, name: "เข้าสู่ระบบ" }
  - expect: { text: "บัญชีของฉัน" }
```

- **จบ flow ด้วย `expect`:** step `expect` ท้าย flow ยัง run ทุก test เพื่อตรวจว่า session ใช้ได้ ถ้าไม่ผ่านจะ login ใหม่หนึ่งครั้ง ถ้า flow ไม่มี `expect` ปิดท้าย test ที่พังจะถูก run ใหม่ทั้ง test หนึ่งครั้งด้วยการ login ใหม่ รวมโค้ดใน test ที่เป็น TypeScript
- **ใช้ session ร่วมกันเมื่อ:** `use` เป็น step แรกของ test หรือของ `beforeEach` และ step ของ flow หลังแทน variable แล้วเหมือนกันทั้งหมด ผู้ใช้คนละคน เว็บคนละเว็บ หรือ browser คนละตัวจึง login แยกกัน
- **ตั้งจาก config:** `settings.keepSession: [login]` ให้ผลเหมือนใส่ใน flow
- **ปิด:** `settings.keepSession: false` ปิดทั้ง project และ `probevia run --fresh-session` ปิดเฉพาะครั้งนั้น
- **login ใหม่ทุก test:** flow ที่ใช้ `download`, `saveAs` หรือค่าที่ได้ระหว่าง run ไม่ถูกจำ session เพราะค่าเหล่านั้นต่างกันทุก test

session อยู่ในหน่วยความจำและหายไปเมื่อ run จบ ไม่ถูกเขียนลงไฟล์ report บอกว่า test ไหน login เอง ใช้ session เดิม หรือ login ใหม่

## หาว่า flow ถูกใช้ที่ไหน

`findFlowUsage(root)` ใน `@probevia/core` คืนรายการ flow ทั้งหมด แต่ละตัวมี

- **`tests`:** test ที่ใช้ flow นี้ ทั้งที่เรียกตรงและเรียกผ่าน flow อื่น
- **`calledFrom`:** บรรทัดที่มี `use` ของ flow นี้ ทั้งใน test และ flow อื่น ใน `.probe.ts` หาเจอเฉพาะที่เขียนชื่อตรงๆ เช่น `p.use("login")`

ไฟล์ที่อ่านไม่ได้อยู่ใน `unreadable` ก่อนลบ flow ต้องดูรายการนี้ด้วย เพราะไฟล์เหล่านั้นอาจเรียกใช้อยู่
