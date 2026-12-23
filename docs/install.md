# ติดตั้ง

คำสั่งเดียว ใช้ได้บนเครื่องที่ยังไม่มี Node.js และไม่ต้องใช้สิทธิ์ผู้ดูแลเครื่อง

Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/patkam/probevia/main/install.ps1 | iex
```

macOS

```sh
curl -fsSL https://raw.githubusercontent.com/patkam/probevia/main/install.sh | sh
```

สคริปต์ของ macOS ใช้บน Linux ได้ด้วย เพิ่ม `--with-deps` ตอนลง browser ถ้าเครื่องยังไม่มี library ที่ browser ต้องใช้

## สิ่งที่สคริปต์ทำ

1. ใช้ Node.js ที่มีอยู่ถ้ารุ่นใช้ได้ ไม่อย่างนั้นดาวน์โหลด Node.js LTS จาก nodejs.org และตรวจ checksum
2. ดาวน์โหลดโค้ดของ Probevia จาก GitHub แล้ว build
3. เพิ่มคำสั่ง `probevia` ใน PATH ของผู้ใช้
4. ลง Chromium เฉพาะเมื่อเครื่องไม่มีทั้ง Chrome และ Edge

ทุกอย่างอยู่ใน `~/.probevia` บน macOS และ `%LOCALAPPDATA%\Probevia` บน Windows ยกเว้น browser ซึ่งอยู่ในโฟลเดอร์กลางของ Playwright

run ซ้ำได้ จะได้ Probevia รุ่นล่าสุดจาก `main`

## ตัวเลือก

ตั้งเป็น environment variable ก่อน run

| ชื่อ                   | ความหมาย                                                                                             | ค่าเริ่มต้น |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ------- |
| `PROBEVIA_BROWSERS`  | browser ที่จะลง เช่น `chromium firefox`, `all` หรือ `none` ส่วน `auto` ลง Chromium เมื่อไม่มี Chrome หรือ Edge | `auto`  |
| `PROBEVIA_HOME`      | ที่ติดตั้ง ใส่ path เต็ม                                                                                    | ดูด้านบน  |
| `PROBEVIA_REF`       | branch, tag หรือ commit ที่จะติดตั้ง                                                                       | `main`  |
| `PROBEVIA_EDIT_PATH` | ใส่ `0` เพื่อไม่ให้แก้ PATH                                                                                | `1`     |

## ถอนการติดตั้ง

Windows

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/patkam/probevia/main/install.ps1))) -Uninstall
```

macOS

```sh
curl -fsSL https://raw.githubusercontent.com/patkam/probevia/main/install.sh | sh -s -- --uninstall
```

project, test และผลการ run ของคุณไม่ถูกแตะ browser ของ Playwright ยังอยู่ เพราะโปรแกรมอื่นอาจใช้ร่วมกัน

## หลังเผยแพร่บน npm

ตอนนี้ Probevia ยังไม่อยู่บน npm สคริปต์จึงต้อง build จากโค้ด เมื่อเผยแพร่แล้ว ขั้นที่ 2 จะเหลือแค่ลง package และคนที่มี Node.js อยู่แล้วจะใช้ `npm i -g probevia` ได้
