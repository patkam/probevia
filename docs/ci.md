# ใช้กับ CI

Probevia run บนเครื่องของคุณเป็นหลัก CI เป็นทางเลือก และใช้ตัวไหนก็ได้ที่ run คำสั่ง shell กับอ่าน JUnit XML ได้

| CI             | ตัวอย่าง                                                              | วางไว้ที่                           |
| -------------- | ------------------------------------------------------------------- | -------------------------------- |
| GitHub Actions | [examples/ci/github-actions.yml](../examples/ci/github-actions.yml) | `.github/workflows/probevia.yml` |
| GitLab CI      | [examples/ci/gitlab-ci.yml](../examples/ci/gitlab-ci.yml)           | `.gitlab-ci.yml`                 |
| Jenkins        | [examples/ci/Jenkinsfile](../examples/ci/Jenkinsfile)               | `Jenkinsfile`                    |

ทั้งสามไฟล์ run กับร้านตัวอย่างใน repo นี้ได้ตามที่เขียน ถ้าจะใช้กับ project ของคุณ แก้สามจุด

- เปลี่ยนบรรทัด `node examples/demo-shop/server.mjs &` เป็นคำสั่งเปิดเว็บของคุณ หรือลบออกถ้าทดสอบเว็บที่เปิดอยู่แล้ว
- เปลี่ยน `examples/demo-shop/tests` เป็นโฟลเดอร์ test ของคุณ หรือลบออกถ้า `probevia.config.yaml` อยู่ที่รากของ repo
- เปลี่ยน path ของ `probevia-results/` ให้ตรงกับโฟลเดอร์ที่มี `probevia.config.yaml`

ตัวอย่างของ Jenkins ต้องมี plugin Docker Pipeline และ JUnit

## สิ่งที่ทุกตัวอย่างทำ

1. ลง Probevia ด้วย [สคริปต์ติดตั้ง](install.md) และตั้ง `PROBEVIA_BROWSERS=none` เพื่อแยกขั้นลง browser
2. ลง browser ด้วย `probevia install-browsers chromium --with-deps` หรือ `auto` แทน `chromium` บนเครื่องที่อาจมี Chrome อยู่แล้วเช่น runner ของ GitHub จะลงเฉพาะเมื่อไม่มี บน Linux ตัวเลือก `--with-deps` ลง library ของระบบที่ browser ต้องใช้ด้วย
3. run test เมื่อมี test พัง `probevia run` จบด้วย exit code 1 job จึงพังตาม ส่วน exit code อื่นคือ 2 ไฟล์ผิด, 3 ไม่ได้ run และ 4 [ข้อมูลใช้ครั้งเดียว](data-pool.md#บน-ci)ไม่พอ
4. อ่าน JUnit XML และเก็บ `probevia-results/` เป็น artifact ทั้งสองขั้นทำงานแม้ test พัง

## headless

Probevia เปิด browser แบบไม่มีหน้าต่างอยู่แล้ว จึงไม่ต้องตั้งค่าเพิ่มหรือใช้ Xvfb อย่าใส่ `--headed` บน CI

## ค่าลับ

ตั้งเป็น secret ของ CI แล้วส่งเข้าเป็น environment variable test เรียกด้วย `"${env.NAME}"` ตาม [config](config.md#ค่าลับ) ภาพและ video แสดงหน้าเว็บตามจริง จึงควรดูว่าใครเปิด artifact ได้บ้าง

## cache ของ browser

browser อยู่นอก repo ที่ `~/.cache/ms-playwright` บน Linux, `~/Library/Caches/ms-playwright` บน macOS และ `%LOCALAPPDATA%\ms-playwright` บน Windows ถ้าตั้ง `PLAYWRIGHT_BROWSERS_PATH` จะย้ายไปที่นั่น

cache โฟลเดอร์นี้ช่วยเฉพาะเมื่อโหลดจาก cache เร็วกว่าดาวน์โหลดใหม่ ลองจับเวลาก่อนใช้ และยังต้องสั่ง `install-browsers --with-deps` ทุกครั้ง เพราะ library ของระบบไม่ได้อยู่ใน cache และคำสั่งนี้ข้าม browser ที่มีรุ่นตรงกันอยู่แล้ว
