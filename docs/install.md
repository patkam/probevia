# ติดตั้ง

- **QA ที่ใช้แอป:** ใช้ตัวติดตั้งของแอปบน [Windows](#แอปบน-windows) หรือ [macOS](#แอปบน-macos)
- **ใช้แค่ terminal:** ใช้[สคริปต์](#cli-ด้วยสคริปต์)

## แอปบน Windows

ไฟล์ `.msi` ไฟล์เดียวสำหรับ Windows 10 และ 11 แบบ x64 ไม่ต้องลง Node.js, Rust หรือ browser เพิ่ม ต้องใช้สิทธิ์ผู้ดูแลเครื่องตอนติดตั้ง

1. ดาวน์โหลด `Probevia_รุ่น_x64_en-US.msi` จาก [Releases](https://github.com/patkam/probevia/releases) ถ้ายังไม่มี release ให้เปิดผลล่าสุดของ [workflow installer](https://github.com/patkam/probevia/actions/workflows/installer.yml) แล้วดาวน์โหลด artifact ชื่อ `msi`
2. เปิดไฟล์ ถ้าขึ้น "Windows protected your PC" ให้กด **More info** แล้วกด **Run anyway** คำเตือนนี้ขึ้นเพราะไฟล์ยังไม่ได้ sign ให้ใช้เฉพาะไฟล์ที่ดาวน์โหลดจาก repo นี้
3. กด Next จนจบ แล้วเปิด Probevia จาก Start menu
4. ถ้าจะใช้คำสั่ง `probevia` ให้เปิด terminal ใหม่หลังติดตั้ง

test ใช้ Chrome หรือ Edge ที่มีในเครื่อง ถ้าไม่มีทั้งคู่ ดาวน์โหลด Chromium ได้ในหน้าตั้งค่าของแอป

- **อัปเดต:** ถ้าแอปเป็นรุ่น 0.1.1 ขึ้นไป กดอัปเดตในแอปได้เลย [รายละเอียด](desktop-app.md#อัปเดตจากในแอป) รุ่น 0.1.0 ให้เปิด `.msi` รุ่นใหม่ทับ ทั้งสองแบบ project และรายการ project ในแอปอยู่เหมือนเดิม
- **ถอน:** Settings > Apps > Installed apps > Probevia > Uninstall โฟลเดอร์ project ของคุณไม่ถูกลบ การตั้งค่าของแอปอยู่ใน `%APPDATA%\dev.probevia.desktop` และ browser ที่ดาวน์โหลดอยู่ใน `%LOCALAPPDATA%\ms-playwright` ลบเองได้
- **เคยลงแอปรุ่นทดลองที่เป็น `.exe`:** ถอนรุ่นนั้นด้วย จะก่อนหรือหลังลง `.msi` ก็ได้ ไม่อย่างนั้นจะมี Probevia สองตัวในเครื่อง CLI ที่ลงด้วยสคริปต์อยู่โฟลเดอร์เดียวกับรุ่นนั้นแต่ไม่หายไปด้วย
- **เคยลง CLI ด้วยสคริปต์:** คำสั่ง `probevia` จะเป็นของตัวที่อยู่ก่อนใน PATH ให้[ถอนตัวที่ลงด้วยสคริปต์](#ถอนการติดตั้ง)ถ้าไม่ใช้แล้ว

ขนาดไฟล์และเวลาติดตั้งอยู่ใน [release notes](releases/0.1.0.md)

## แอปบน macOS

ไฟล์ `.dmg` สำหรับ macOS 14 (Sonoma) ขึ้นไป มีสองไฟล์ เลือกตามชิปของเครื่อง ดูได้ที่เมนู Apple > About This Mac ไม่ต้องลง Node.js หรือ Rust เพิ่ม

1. ดาวน์โหลด `Probevia_รุ่น_aarch64.dmg` สำหรับ Apple silicon หรือ `Probevia_รุ่น_x64.dmg` สำหรับ Intel จาก [Releases](https://github.com/patkam/probevia/releases) ถ้ายังไม่มีไฟล์ของ macOS ให้เปิดผลล่าสุดของ [workflow installer](https://github.com/patkam/probevia/actions/workflows/installer.yml) แล้วดาวน์โหลด artifact ชื่อ `dmg-aarch64` หรือ `dmg-x64`
2. เปิดไฟล์ แล้วลาก Probevia ไปที่ Applications
3. เปิด Probevia จาก Applications ครั้งแรก macOS จะไม่ยอมเปิด เพราะ Apple ยังไม่ได้ตรวจแอปนี้ ให้ปิดข้อความนั้น แล้วไปที่ System Settings > Privacy & Security เลื่อนลงมากด **Open Anyway** ทำครั้งเดียว และทำเฉพาะกับไฟล์ที่ดาวน์โหลดจาก repo นี้

test ใช้ Chrome หรือ Edge ที่มีในเครื่อง ถ้าไม่มีทั้งคู่ ดาวน์โหลด Chromium ได้ในหน้าตั้งค่าของแอป

- **คำสั่ง `probevia`:** แอปบน macOS ไม่ได้เพิ่มคำสั่งใน terminal ให้ ถ้าจะใช้ ให้ลง [CLI ด้วยสคริปต์](#cli-ด้วยสคริปต์)
- **อัปเดต:** ถ้าแอปใหม่กว่ารุ่น 0.1.3 กดอัปเดตในแอปได้เลย [รายละเอียด](desktop-app.md#อัปเดตจากในแอป) รุ่น 0.1.3 และเก่ากว่า ให้ปิดแอป แล้วลากรุ่นใหม่ทับใน Applications ทั้งสองแบบ project และรายการ project ในแอปอยู่เหมือนเดิม
- **ถอน:** ลาก Probevia จาก Applications ไปที่ถังขยะ โฟลเดอร์ project ของคุณไม่ถูกลบ การตั้งค่าของแอปอยู่ใน `~/Library/Application Support/dev.probevia.desktop` และ browser ที่ดาวน์โหลดอยู่ใน `~/Library/Caches/ms-playwright` ลบเองได้

## CLI ด้วยสคริปต์

คำสั่งเดียว ใช้ได้บนเครื่องที่ยังไม่มี Node.js และไม่ต้องใช้สิทธิ์ผู้ดูแลเครื่อง

Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/patkam/probevia/main/install.ps1 | iex
```

macOS 14 (Sonoma) ขึ้นไป ทั้ง Apple silicon และ Intel และ Linux

```sh
curl -fsSL https://raw.githubusercontent.com/patkam/probevia/main/install.sh | sh
```

macOS ที่เก่ากว่า 14 ใช้ไม่ได้ เพราะ Playwright 1.63 ไม่มี browser ให้ สคริปต์จะหยุดก่อนติดตั้ง

บน Linux ถ้าเครื่องยังไม่มี library ที่ browser ต้องใช้ ให้ run `probevia install-browsers chromium --with-deps` หลังติดตั้ง

### สิ่งที่สคริปต์ทำ

1. ใช้ Node.js ที่มีอยู่ถ้ารุ่นใช้ได้ ไม่อย่างนั้นดาวน์โหลด Node.js LTS จาก nodejs.org และตรวจ checksum
2. ดาวน์โหลดโค้ดของ Probevia จาก GitHub แล้ว build
3. เพิ่มคำสั่ง `probevia` ใน PATH ของผู้ใช้
4. ลง Chromium เฉพาะเมื่อเครื่องไม่มีทั้ง Chrome และ Edge

ถ้าขั้นที่ 4 ดาวน์โหลด browser ไม่สำเร็จ เช่น network ของบริษัทปิดเว็บของ Playwright คำสั่ง `probevia` ยังติดตั้งแล้ว สคริปต์จะบอกท้ายสุดว่าให้ลง Chrome หรือ Edge หรือ run `probevia install-browsers chromium` อีกครั้ง และจบด้วย exit code 1

ทุกอย่างอยู่ใน `~/.probevia` บน macOS และ Linux และอยู่ใน `%LOCALAPPDATA%\Probevia` บน Windows ยกเว้น browser ซึ่งอยู่ในโฟลเดอร์กลางของ Playwright

run ซ้ำได้ จะได้ Probevia รุ่นล่าสุดจาก `main`

### ตัวเลือก

ตั้งเป็น environment variable ก่อน run

| ชื่อ                   | ความหมาย                                                                                             | ค่าเริ่มต้น |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ------- |
| `PROBEVIA_BROWSERS`  | browser ที่จะลง เช่น `chromium firefox`, `all` หรือ `none` ส่วน `auto` ลง Chromium เมื่อไม่มี Chrome หรือ Edge | `auto`  |
| `PROBEVIA_HOME`      | ที่ติดตั้ง ใส่ path เต็ม                                                                                    | ดูด้านบน  |
| `PROBEVIA_REF`       | branch, tag หรือ commit ที่จะติดตั้ง                                                                       | `main`  |
| `PROBEVIA_EDIT_PATH` | ใส่ `0` เพื่อไม่ให้แก้ PATH                                                                                | `1`     |

### ถอนการติดตั้ง

Windows

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/patkam/probevia/main/install.ps1))) -Uninstall
```

macOS และ Linux

```sh
curl -fsSL https://raw.githubusercontent.com/patkam/probevia/main/install.sh | sh -s -- --uninstall
```

project, test และผลการ run ของคุณไม่ถูกแตะ browser ของ Playwright ยังอยู่ เพราะโปรแกรมอื่นอาจใช้ร่วมกัน

### หลังเผยแพร่บน npm

ตอนนี้ Probevia ยังไม่อยู่บน npm สคริปต์จึงต้อง build จากโค้ด เมื่อเผยแพร่แล้ว ขั้นที่ 2 จะเหลือแค่ลง package และคนที่มี Node.js อยู่แล้วจะใช้ `npm i -g probevia` ได้
