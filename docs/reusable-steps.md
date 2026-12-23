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

## หาว่า flow ถูกใช้ที่ไหน

`findFlowUsage(root)` ใน `@probevia/core` คืนรายการ flow ทั้งหมด แต่ละตัวมี

- **`tests`:** test ที่ใช้ flow นี้ ทั้งที่เรียกตรงและเรียกผ่าน flow อื่น
- **`calledFrom`:** บรรทัดที่มี `use` ของ flow นี้ ทั้งใน test และ flow อื่น

ไฟล์ที่อ่านไม่ได้อยู่ใน `unreadable` ก่อนลบ flow ต้องดูรายการนี้ด้วย เพราะไฟล์เหล่านั้นอาจเรียกใช้อยู่
