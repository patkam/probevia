# test หน้าจอโดยไม่มี backend จริง

test 5 ตัวของหน้าตัวอย่างใน [shop-demo ของ Mockvia](https://github.com/patkam/mockvia/tree/main/examples/shop-demo) หน้าเว็บเรียก `https://api.example.com` ซึ่งไม่มีอยู่จริง Mockvia ตอบแทนทั้งหมด

ใน repo ของ Mockvia run `pnpm install` และ `pnpm build` หนึ่งครั้ง แล้วเปิดทิ้งไว้สอง terminal

```sh
node packages/cli/dist/main.js serve examples/shop-demo
node examples/shop-demo/web/serve.mjs
```

ใน repo นี้

```sh
pnpm probevia run examples/mockvia/tests
```

| ไฟล์ใน `tests/`                    | ตัวอย่างของ                              |
| --------------------------------- | -------------------------------------- |
| `login.probe.yaml`                | matcher เลือก response และตรวจ body ที่ส่ง |
| `login-wrong-password.probe.yaml` | response ของรหัสผ่านที่ผิด                  |
| `order.probe.yaml`                | state ของตะกร้า ที่ล้างก่อนแต่ละ test        |
| `system-down.probe.yaml`          | preset ที่ทำให้หลาย API พังพร้อมกัน          |
| `slow-network.probe.yaml`         | step `mock` ที่ให้ API ตอบช้า              |

ถ้า port ชนกัน แก้ใน `probevia.config.yaml`
