# ใช้ mock API จาก Mockvia

[Mockvia](https://github.com/patkam/mockvia) ตอบ API ด้วย response ที่เลือกไว้ ระหว่าง run Probevia ดัก request ของหน้าเว็บที่ตรงกับ `intercept` แล้วส่งไป Mockvia โดยไม่ต้องแก้ตัวเว็บ ตัวอย่างที่ run ได้จริงอยู่ใน [examples/mockvia](../examples/mockvia)

## ตั้งค่า

```yaml
mockvia:
  url: http://127.0.0.1:4100
  intercept:
    - https://api.example.com/**
    - "**/login"
  strict: true
```

| field        | ความหมาย                                                  | ค่าเริ่มต้น                 |
| ------------ | --------------------------------------------------------- | ----------------------- |
| `enabled`    | `false` คือไม่ใช้ Mockvia                                    | `true`                  |
| `url`        | control API ของ Mockvia ไม่ใช่ mock server                  | `http://127.0.0.1:4100` |
| `intercept`  | URL ที่ส่งไป Mockvia ขึ้นต้นด้วย `http://`, `https://` หรือ `**`  | `[]`                    |
| `strict`     | `true` คือ test พังเมื่อ request ใน `intercept` ไม่มี mock ที่ตรง | `false`                 |
| `resetState` | `false` คือไม่ล้าง state ของ Mockvia ก่อนแต่ละ test            | `true`                  |

- `*` แทน path หนึ่งช่วง `**` แทนกี่ช่วงก็ได้ รูปแบบที่ไม่มี `?` ไม่สนใจ query
- `environments.<name>.mockvia` ทับทีละ field เช่น `enabled: false` ใน environment ที่ใช้ API จริง
- ใน test ใส่ `mockvia: off` เพื่อไม่ใช้ Mockvia หรือ `mockvia: { resetState: false }` เพื่อเก็บ state
- ในแอปตั้งค่าเดียวกันได้ที่หน้าตั้งค่า ทดสอบการเชื่อมต่อ และเติม `intercept` จาก mock ที่มี

ก่อน test แรก Probevia ถาม Mockvia ว่าเปิดอยู่ไหม และชื่อใน step `mock` กับ `expectMock` มีจริงไหม ถ้าไม่ผ่าน test ที่ใช้ Mockvia พังทันทีโดยไม่เปิด browser และไม่ run ซ้ำ

## step mock

```yaml
- mock: { route: post-login, response: error-500 }
- mock: { preset: ระบบล่ม }
```

- มีผลจนจบ test แล้ว Probevia ยกเลิก override ทั้งหมดใน Mockvia แม้ test พังหรือกด Ctrl+C
- ถ้ามี override หรือ preset ค้างอยู่ก่อน run Probevia เตือนแต่ไม่ลบ และ test ได้ response ตามนั้น จนจบ test แรกที่มี step `mock`

## step expectMock

```yaml
- expectMock:
    route: post-login
    response: ok-200
    matcher: right-password
    body: { username: demo, "items[0].id": 7 }
    query: { from: app }
    times: 1
```

- ต้องมีแค่ `route` ที่เหลือใส่เฉพาะที่อยากตรวจ
- `body` และ `query` เทียบเฉพาะ field ที่ใส่ เลขกับข้อความที่เขียนเหมือนกันถือว่าเท่ากัน
- ไม่ใส่ `times` คืออย่างน้อย 1 ครั้ง ใส่ `0` คือต้องไม่มี
- รอจนเจอหรือหมด timeout ถ้าพังจะบอก request ที่ mock นั้นได้รับ โดยซ่อน field ที่ชื่อดูเป็นค่าลับ

## ผลการ run

- แท็บ Mock ของแต่ละ test บอก method, URL, mock, สิ่งที่เลือก response, status และเวลา ไม่เก็บ header กับ body
- mock coverage นับ matcher และ default ที่มี request ใช้แล้ว เทียบกับทั้งหมดใน Mockvia response ที่ได้จาก step `mock` แสดงแยกและไม่นับ ถ้า run แค่บาง test report บอกไว้
- ถ้าผลตรวจล่าสุดใน Mockvia บอกว่า response ไม่ตรงกับ API จริงแล้ว run เตือนแม้ test ผ่าน

## ข้อจำกัด

- ดักได้เฉพาะ request จาก browser ถ้าเป็น request ระหว่าง server ให้ตั้ง base URL ของ API ที่ server ของคุณเป็น mock server ของ Mockvia เช่น `http://127.0.0.1:4000` `expectMock` เห็น request เหล่านี้ด้วย ถ้า mock นั้นไม่มี request จาก browser ใน test เดียวกัน
- request จาก service worker, WebSocket และโค้ดที่เขียนเองใน `.probe.ts` ไม่ถูกดัก
- ห้ามสอง run ใช้ Mockvia ตัวเดียวกันพร้อมกัน เพราะเปลี่ยน response ของกันและกัน
