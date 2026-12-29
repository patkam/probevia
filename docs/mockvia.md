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

| field        | ความหมาย                                                                                       | ค่าเริ่มต้น                 |
| ------------ | ---------------------------------------------------------------------------------------------- | ----------------------- |
| `enabled`    | `false` คือไม่ใช้ Mockvia                                                                         | `true`                  |
| `url`        | control API ของ Mockvia ไม่ใช่ mock server                                                       | `http://127.0.0.1:4100` |
| `token`      | token ของ Mockvia ที่ deploy ไว้ เช่น `${env.MOCKVIA_TOKEN}` ดู[ใช้ร่วมกันทั้งทีม](#ใช้-mockvia-ร่วมกันทั้งทีม) | ไม่มี                     |
| `intercept`  | URL ที่ส่งไป Mockvia ขึ้นต้นด้วย `http://`, `https://` หรือ `**`                                       | `[]`                    |
| `strict`     | `true` คือ test พังเมื่อ request ใน `intercept` ไม่มี mock ที่ตรง                                      | `false`                 |
| `resetState` | `false` คือไม่ล้าง state ของ Mockvia ก่อนแต่ละ test                                                 | `true`                  |

- `*` แทน path หนึ่งช่วง `**` แทนกี่ช่วงก็ได้ รูปแบบที่ไม่มี `?` ไม่สนใจ query
- `environments.<name>.mockvia` ทับทีละ field เช่น `enabled: false` ใน environment ที่ใช้ API จริง
- ใน test ใส่ `mockvia: off` เพื่อไม่ใช้ Mockvia หรือ `mockvia: { resetState: false }` เพื่อเก็บ state
- ในแอปตั้งค่าเดียวกันได้ที่หน้าตั้งค่า ทดสอบการเชื่อมต่อ และเติม `intercept` จาก mock ที่มี

ก่อน test แรก Probevia ถาม Mockvia ว่าเปิดอยู่ไหม และชื่อใน step `mock` กับ `expectMock` มีจริงไหม ถ้าไม่ผ่าน test ที่ใช้ Mockvia พังทันทีโดยไม่เปิด browser และไม่ run ซ้ำ

## run พร้อมกัน

เมื่อ Mockvia มี session แต่ละ test ได้ session ของตัวเอง ทั้ง override, preset และ state จึงไม่ปนกับ test อื่น หลายคนหรือหลาย terminal run พร้อมกันกับ Mockvia ตัวเดียวได้ ไม่ต้องตั้งค่าเพิ่ม ภายใน run เดียว test ยังทำงานทีละตัว

- ต้องใช้ Mockvia ที่ใหม่กว่า 0.1.0 รุ่น 0.1.0 ยังใช้ได้เหมือนเดิมแต่ต้อง run ทีละชุด และ run ที่มี step `mock` จะเตือนเรื่องนี้
- response ที่บังคับไว้ในแอป Mockvia ไม่มีผลกับ test ให้ใส่ step `mock` ใน test แทน Probevia เตือนเมื่อพบ
- บน Mockvia ในเครื่อง test ที่ตั้ง `resetState: false` และ project ที่ `intercept` ว่าง ใช้ค่ากลางร่วมกัน จึงต้อง run ทีละชุด

## ใช้ Mockvia ร่วมกันทั้งทีม

```yaml
mockvia:
  url: https://control.mock.team
  token: ${env.MOCKVIA_TOKEN}
  intercept:
    - https://api.example.com/**
```

- `url` คือ control API ของ server ที่เปิดด้วย `mockvia serve --host 0.0.0.0` และ `MOCKVIA_TOKEN` วิธีตั้ง server อยู่ใน[คู่มือของ Mockvia](https://github.com/patkam/mockvia/blob/main/docs/th/reference-cli.md)
- CLI, CI และ MCP server อ่าน token จาก environment variable หรือ `.env` เขียน token ลงใน config ตรงๆ ไม่ได้
- ในแอปใส่ token ที่หน้าตั้งค่า ช่องนี้มีเมื่อ `url` ไม่ใช่เครื่องนี้ แอปเก็บไว้ใน keychain ของเครื่อง ไม่ลงไฟล์ ถ้ามีทั้งสองที่ ใช้ค่าจาก environment variable
- token ไม่อยู่ใน report, log และผลการ run ถ้า `url` เป็น `http://` token วิ่งเป็นข้อความธรรมดา ให้ใช้ `https://` เมื่อออกนอก network ของทีม
- ทุก test ใช้ session เสมอ ส่วน test ที่ตั้ง `resetState: false` ใช้ state ร่วมกันเฉพาะใน run เดียวกัน
- server ที่ตั้ง `--mock-token` ยังใช้ไม่ได้

## step mock

```yaml
- mock: { route: post-login, response: error-500 }
- mock: { preset: ระบบล่ม }
```

- มีผลเฉพาะ test นั้นและจบพร้อม test แม้ test พังหรือกด Ctrl+C
- ถ้า Mockvia ไม่มี session step นี้มีผลกับทุก request จนจบ test และถ้ามี override หรือ preset ค้างอยู่ก่อน run Probevia เตือนแต่ไม่ลบ test ได้ response ตามนั้น จนจบ test แรกที่มี step `mock`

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

- ดักได้เฉพาะ request จาก browser ถ้าเป็น request ระหว่าง server ให้ตั้ง base URL ของ API ที่ server ของคุณเป็น mock server ของ Mockvia เช่น `http://127.0.0.1:4000` `expectMock` เห็น request เหล่านี้ด้วย ถ้า mock นั้นไม่มี request จาก browser ใน test เดียวกัน แต่ request ระหว่าง server ไม่มี session จึงไม่ได้ response จาก step `mock` ยกเว้น test ที่ตั้ง `resetState: false` กับ Mockvia ในเครื่อง และบน Mockvia ที่ deploy ไว้ `expectMock` ไม่เห็น
- request จาก service worker, WebSocket และโค้ดที่เขียนเองใน `.probe.ts` ไม่ถูกดัก
- ถ้า Mockvia ไม่มี session ห้ามสอง run ใช้ Mockvia ตัวเดียวกันพร้อมกัน เพราะเปลี่ยน response ของกันและกัน
