# MCP server

[English](#english)

`probevia mcp` ให้ AI อย่าง Claude เปิดเว็บ ร่าง test, run test และอ่านผลผ่าน [Model Context Protocol](https://modelcontextprotocol.io) ทำงานบนเครื่องของคุณผ่าน stdio

## ตั้งค่าจากแอป desktop

ถ้าใช้[แอป desktop](desktop-app.md) ไม่ต้องติดตั้งคำสั่ง `probevia` แยก

1. เปิด project ในแอป ไปที่ "ตั้งค่า" แล้วหาส่วน "MCP server ให้ AI ใช้ Probevia"
2. กด "คัดลอกข้อความ" ข้อความมี path ของแอปและ project บนเครื่องคุณอยู่แล้ว
3. วางใน `claude_desktop_config.json` ตามหัวข้อ [Claude Desktop](#claude-desktop) แล้วปิด Claude Desktop ให้สนิทและเปิดใหม่

ข้อความบน Windows หน้าตาแบบนี้

```json
{
  "mcpServers": {
    "probevia": {
      "command": "C:\\Users\\me\\AppData\\Local\\Probevia\\probevia-node.exe",
      "args": [
        "C:\\Users\\me\\AppData\\Local\\Probevia\\engine\\dist\\cli.mjs",
        "mcp",
        "--project",
        "C:\\Users\\me\\shop"
      ]
    }
  }
}
```

macOS

```json
{
  "mcpServers": {
    "probevia": {
      "command": "/Applications/Probevia.app/Contents/MacOS/probevia-node",
      "args": [
        "/Applications/Probevia.app/Contents/Resources/engine/dist/cli.mjs",
        "mcp",
        "--project",
        "/Users/me/shop"
      ]
    }
  }
}
```

- Claude Desktop เปิด MCP server เอง ไม่ต้องเปิดแอป Probevia ค้างไว้
- เอาเครื่องหมายหน้า "เปิด" ออกเพื่อหยุดรับคำสั่งจาก AI ใน project นี้ มีผลกับคำสั่งถัดไปทันที แอปเก็บค่านี้เป็น [`mcp.enabled`](config.md#mcp)
- เพิ่มหรือลบโดเมนที่ AI เปิดได้ในส่วนเดียวกัน มีผลทันทีเช่นกัน
- ถ้าย้ายแอปหรือ project ให้คัดลอกข้อความใหม่ บน macOS ให้ย้ายแอปเข้า Applications ก่อนคัดลอก
- ปิด Claude Desktop ก่อนอัปเดตหรือลบแอป เพราะ MCP server ใช้ไฟล์ของแอปอยู่

ถ้าไม่ใช้แอป ทำตามหัวข้อถัดไป

## เตรียมเครื่อง

1. [ติดตั้ง Probevia](install.md) แล้วลอง `probevia --version` ใน terminal ใหม่
2. ถ้าเครื่องไม่มี Chrome หรือ Edge ให้ลง browser ด้วย `probevia install-browsers chromium`
3. ต้องมีโฟลเดอร์ project ถ้ายังไม่มี สร้างด้วย `probevia init shop --url https://shop.example.com`

ถ้าใช้จาก repo นี้โดยไม่มีคำสั่ง `probevia` ให้ run `pnpm install` และ `pnpm build` ก่อน แล้วเปลี่ยนคำสั่งในหัวข้อถัดไปเป็น `node` ตามด้วย path เต็มของ `packages/cli/dist/main.js`

## Claude Desktop

เปิด Settings > Developer > Edit Config แล้วแก้ไฟล์ `claude_desktop_config.json` ที่ปุ่มนี้พาไป ที่อยู่ของไฟล์ต่างกันตามวิธีติดตั้ง

- **Windows:** `%APPDATA%\Claude` หรือโฟลเดอร์ชื่อขึ้นต้นด้วย `claude_` ใน `%LOCALAPPDATA%\Claude-Data`
- **macOS:** `~/Library/Application Support/Claude`

ใส่ข้อความนี้โดยเปลี่ยน path เป็นของ project คุณ ต้องเป็น path เต็ม ถ้ามี `mcpServers` อยู่แล้วให้เพิ่มเฉพาะส่วน `probevia`

Windows

```json
{
  "mcpServers": {
    "probevia": {
      "command": "cmd",
      "args": ["/c", "probevia", "mcp", "--project", "C:\\Users\\me\\shop"]
    }
  }
}
```

macOS ใส่ path เต็มของคำสั่ง `probevia` เพราะ Claude Desktop ที่เปิดจาก Dock หรือ Finder อาจไม่เห็น PATH ที่สคริปต์เพิ่มไว้ใน `~/.zshrc` path ที่สคริปต์ติดตั้งคือ `/Users/ชื่อผู้ใช้/.probevia/bin/probevia` ดูของเครื่องคุณได้ด้วย `which probevia` ใน terminal

```json
{
  "mcpServers": {
    "probevia": {
      "command": "/Users/me/.probevia/bin/probevia",
      "args": ["mcp", "--project", "/Users/me/shop"]
    }
  }
}
```

บันทึก ปิด Claude Desktop ให้สนิท (ปิดหน้าต่างอย่างเดียวไม่พอ) แล้วเปิดใหม่ จะเห็น `probevia` ในปุ่ม + ใต้ Connectors

## Claude Code

run ในโฟลเดอร์ที่ใช้ Claude Code

Windows

```sh
claude mcp add probevia -- cmd /c probevia mcp --project C:\Users\me\shop
```

macOS

```sh
claude mcp add probevia -- probevia mcp --project /Users/me/shop
```

ตรวจด้วย `claude mcp list` ต้องขึ้นว่า Connected

## AI ตัวอื่น

AI ที่เปิด MCP server ผ่าน stdio ได้ใช้ `probevia mcp` ได้เหมือนกัน เปลี่ยน path เป็นของ project คุณ

ถ้าใช้แอป desktop โดยไม่มีคำสั่ง `probevia` ให้คัดลอกข้อความจากแอป แล้วใช้ `command` และ `args` ในนั้นแทน

### Codex

Windows

```sh
codex mcp add probevia -- cmd /c probevia mcp --project C:\Users\me\shop
```

macOS

```sh
codex mcp add probevia -- probevia mcp --project /Users/me/shop
```

ตรวจด้วย `/mcp` ใน Codex คำสั่งนี้เขียนลง `~/.codex/config.toml` ซึ่ง Codex CLI, extension ใน IDE และแอป ChatGPT บนเครื่องใช้ร่วมกัน ([เอกสารของ Codex](https://learn.chatgpt.com/docs/extend/mcp))

ถ้าขึ้นว่าเปิด server ไม่ทัน ให้เพิ่ม `startup_timeout_sec = 30` ใต้ `[mcp_servers.probevia]` ในไฟล์นั้น

### Grok Build

Windows

```sh
grok mcp add probevia -- cmd /c probevia mcp --project C:\Users\me\shop
```

macOS

```sh
grok mcp add probevia -- probevia mcp --project /Users/me/shop
```

ตรวจด้วย `grok mcp doctor probevia` ต้องเจอ 21 tools ([เอกสารของ Grok Build](https://docs.grok.com/build/features/mcp-servers))

### Gemini CLI

Windows

```sh
gemini mcp add --scope user probevia cmd -- /c probevia mcp --project C:\Users\me\shop
```

macOS

```sh
gemini mcp add --scope user probevia probevia -- mcp --project /Users/me/shop
```

ตรวจด้วย `gemini mcp list` ต้องขึ้นว่า Connected ถ้าขึ้นว่า Disabled ให้เปิด `gemini` ในโฟลเดอร์นั้นแล้วเลือกเชื่อถือโฟลเดอร์ก่อน ([เอกสารของ Gemini CLI](https://geminicli.com/docs/tools/mcp-server))

### Kiro

ใส่ข้อความ JSON เดียวกับ [Claude Desktop](#claude-desktop) ในไฟล์ใดไฟล์หนึ่ง

- **ทุกโฟลเดอร์:** `~/.kiro/settings/mcp.json`
- **เฉพาะโฟลเดอร์ที่เปิดอยู่:** `.kiro/settings/mcp.json`

Kiro ต่อ server เองเมื่อบันทึกไฟล์ ใน Kiro IDE เปิดไฟล์ได้จาก Command Palette ด้วย "Kiro: Open user MCP config (JSON)" ([เอกสารของ Kiro](https://kiro.dev/docs/mcp/configuration/))

### โปรแกรมอื่น

โปรแกรมที่ตั้งค่าด้วย `mcpServers` ใช้ข้อความ JSON ของ [Claude Desktop](#claude-desktop) ได้ ดูที่อยู่ไฟล์จากเอกสารของโปรแกรมนั้น

## ลองกับร้านตัวอย่าง

เปิดร้านด้วย `node examples/demo-shop/server.mjs` แล้วตั้ง `--project` เป็น path เต็มของ `examples/demo-shop`

| สั่ง Claude ว่า                                           | ผลที่ควรได้                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| เปิดหน้าแรกของร้าน ค้นหาคำว่า หูฟัง แล้วถ่ายภาพ บอกว่าเจออะไรบ้าง | เจอ หูฟังไร้สาย รุ่น A1 ราคา 1290 บาท และ หูฟังครอบหู รุ่น B2 ราคา 2490 บาท พร้อม path ของภาพ          |
| บันทึกที่ทำเมื่อกี้เป็น test ชื่อ ลองค้นหาหูฟัง ใส่ tag draft แล้ว run | ได้ไฟล์ `tests/ลองค้นหาหูฟัง.probe.yaml` และ run ผ่าน 1 test                                      |
| run test ในโฟลเดอร์ failing แล้วสรุปว่าตัวไหนพังเพราะอะไร    | พัง 2 test: ตัวแรกคาดว่าเจอ สายชาร์จ แต่เจอ หูฟังไร้สาย รุ่น A1 ตัวที่สองคาดว่าขึ้น ใส่ตะกร้าแล้ว แต่ขึ้น สินค้าหมด |

test ที่ AI บันทึกมี `needsReview: true` และยังไม่มี step `expect` ให้คนตรวจ เพิ่ม `expect` แล้วลบ `needsReview` ออก

## tool ที่มี

| tool                                                        | ทำอะไร                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `web_open`, `web_snapshot`                                  | เปิดหน้า และอ่านหน้าเป็นข้อความย่อพร้อม locator                                                    |
| `web_dialog`, `web_tab`                                     | ตอบกล่องข้อความที่คำสั่งถัดไปเปิด และสลับหรือปิดแท็บ                                                   |
| `web_read`                                                  | เก็บข้อความบนหน้าเป็น variable ให้ step ถัดไป                                                    |
| `web_click`, `web_type`, `web_press`                        | คลิก พิมพ์ และกดปุ่มคีย์บอร์ด                                                                      |
| `web_screenshot`, `web_close`                               | ถ่ายภาพเก็บใน `probevia-results/mcp-screenshots/` และปิด browser                              |
| `save_test`                                                 | บันทึก step ที่ทำเป็นไฟล์ใหม่ใน `tests/` ไม่เขียนทับไฟล์เดิม                                           |
| `list_tests`, `run_tests`, `get_results`                    | ดูรายการ test, run และอ่านผล ถ้า run นานกว่า 40 วินาที AI จะเรียก `get_results` ต่อจนจบ            |
| `mockvia_list_routes`, `mockvia_match`                      | ดู mock, response และ preset ใน [Mockvia](mockvia.md) และถามว่า request หนึ่งจะได้ response ไหน |
| `mockvia_override`, `mockvia_apply_preset`, `mockvia_reset` | ตั้ง response หรือ preset ให้หน้าเว็บที่ AI เปิดอยู่ และยกเลิก                                         |
| `create_project`, `add_target`                              | สร้าง project ใหม่ในโฟลเดอร์ของ `--projects-dir` (ปกติคือโฟลเดอร์ project) และเพิ่มเว็บเป้าหมาย      |

`--env <name>` เลือก environment ที่ AI ใช้

## AI ทำอะไรได้แค่ไหน

- **เปิดได้เฉพาะโดเมนที่อนุญาต** ปกติคือโดเมนของเว็บเป้าหมาย กำหนดเองได้ด้วย [`mcp.allowlist`](config.md#mcp) ครอบคลุมหน้าที่เปิด หน้าที่ redirect ไป หน้าต่างใหม่ และ test ที่ AI สั่ง run แต่ไม่รวม iframe กับไฟล์ที่หน้าเว็บโหลดเอง และไม่รวมโค้ดในไฟล์ `*.probe.ts` ที่เรียก API เอง ใน Firefox และ WebKit เว็บที่ถูก redirect ไปอาจได้รับ request แรกก่อนถูกปิด
- **เพิ่มโดเมนให้ตัวเองไม่ได้** เว็บที่เพิ่มด้วย `add_target` เปิดไม่ได้จนกว่าคนจะเพิ่มใน allowlist ส่วน project ที่สร้างด้วย `create_project` เปิดไม่ได้จนกว่าคนจะตรวจและเปิด MCP server ใหม่
- **run step `shell` ไม่ได้** test ที่มี step นี้ต้องให้คน run เอง
- **ทุกคำสั่งถูกจดไว้** ที่ `probevia-results/mcp-log/` วันละไฟล์ บรรทัดละคำสั่งในรูปแบบ JSON
- **ค่าลับถูกแทนด้วย `••••`** ในคำตอบและ log ให้ AI พิมพ์รหัสผ่านด้วย `${env.QA_PASSWORD}` จากไฟล์ `.env` แทนค่าจริง ถ้าพิมพ์ค่าจริงในช่องรหัสผ่าน ไฟล์ test จะเก็บเป็น `${env.QA_PASSWORD}` ค่าลับที่คุณพิมพ์ในแชตเองยังอยู่ในแชต

## แก้ปัญหา

- **ไม่พบคำสั่ง `probevia` หรือ `spawn probevia ENOENT`:** โปรแกรมหาคำสั่งใน PATH ไม่เจอ ใส่ path เต็มแทนคำว่า `probevia` หาได้ด้วย `which probevia` บน macOS หรือ `where probevia` บน Windows แล้วปิดโปรแกรมให้สนิทและเปิดใหม่ บน Windows ถ้าเพิ่งติดตั้ง ลองเปิดโปรแกรมใหม่ก่อนก็ได้
- **ไม่เห็น `probevia` ใน Claude Desktop:** ตรวจว่า JSON ถูกต้องและปิดโปรแกรมสนิทแล้ว ดู log `mcp-server-probevia.log` บน Windows อยู่ที่ `%LOCALAPPDATA%\Claude\logs` หรือ `%APPDATA%\Claude\logs` ส่วน macOS อยู่ที่ `~/Library/Logs/Claude`
- **เคยใช้ได้แล้วต่อไม่ติดหลังเปลี่ยนรุ่น Node.js:** ถ้าใช้ nvm คำสั่ง `probevia` ใช้ Node.js รุ่นที่เลือกอยู่ เปลี่ยนกลับไปรุ่นที่ใช้ได้ คือ 22.18, 24.11 หรือ 26 ขึ้นไป หรือ run ตัวติดตั้งซ้ำ
- **บอกว่ายังไม่ได้ลง browser ทั้งที่ลงแล้ว:** ถ้าตั้ง `PLAYWRIGHT_BROWSERS_PATH` ไว้ โปรแกรมอาจไม่ส่งค่านี้ต่อ ให้ใส่ใน `env` ข้าง `args` ของ config
- **บอกว่า MCP server ปิดอยู่:** เปิดในหน้าตั้งค่าของแอป หรือตั้ง `mcp.enabled` เป็น `true` แล้วสั่งใหม่
- **ไม่อนุญาตให้เปิดเว็บ:** เพิ่มโดเมนใน `mcp.allowlist` แล้วสั่งใหม่ได้เลย ไม่ต้องเปิด server ใหม่
- **ไม่พบโฟลเดอร์ project:** ใช้ path เต็มหลัง `--project`

## English

`probevia mcp` lets an AI such as Claude open your site, draft tests, run them and read the results over the [Model Context Protocol](https://modelcontextprotocol.io). It runs on your computer over stdio. Tool descriptions and messages are in Thai, and Claude answers in your language.

### Set up from the desktop app

With the [desktop app](desktop-app.md) (Thai) you do not need the `probevia` command.

1. Open your project in the app, go to Settings and find "MCP server for AI".
2. Press "Copy text". The text already has the paths of the app and your project. It looks like the [Windows and macOS examples above](#ตั้งค่าจากแอป-desktop).
3. Paste it into `claude_desktop_config.json` as described in [Set up Claude Desktop](#set-up-claude-desktop), quit Claude Desktop completely and open it again.

- Claude Desktop starts the MCP server itself, so the Probevia app does not have to stay open.
- Untick "On" to stop taking commands from the AI in this project. It applies from the next command. The app saves it as [`mcp.enabled`](config.md#mcp).
- Add or remove the domains that the AI may open in the same place. That also applies at once.
- If you move the app or the project, copy the text again. On macOS, move the app to Applications first.
- Quit Claude Desktop before you update or remove the app, because the MCP server uses the app's files.

Without the app, follow the next sections.

### Before you start

1. [Install Probevia](install.md) (Thai), then try `probevia --version` in a new terminal.
2. If you have neither Chrome nor Edge, install a browser with `probevia install-browsers chromium`.
3. Have a project folder. To make one, run `probevia init shop --url https://shop.example.com`.

To use this repository without the `probevia` command, run `pnpm install` and `pnpm build`, then replace the command below with `node` and the full path of `packages/cli/dist/main.js`.

### Set up Claude Desktop

Open Settings > Developer > Edit Config and edit the `claude_desktop_config.json` that the button shows. Its folder depends on how Claude Desktop was installed:

- **Windows:** `%APPDATA%\Claude`, or a folder whose name starts with `claude_` in `%LOCALAPPDATA%\Claude-Data`
- **macOS:** `~/Library/Application Support/Claude`

Paste the [Windows or macOS text above](#claude-desktop) and change the path to your project. Use a full path. On macOS, also use the full path of `probevia` in `command`, because Claude Desktop opened from the Dock or Finder may not see the PATH that the script adds to `~/.zshrc`. The script installs it as `/Users/your-name/.probevia/bin/probevia`; `which probevia` in a terminal shows yours. If the file already has `mcpServers`, add only the `probevia` part.

Save, quit Claude Desktop completely (closing the window is not enough) and open it again. `probevia` appears under the + button, in Connectors.

### Set up Claude Code

Run this in the folder where you use Claude Code.

```sh
claude mcp add probevia -- cmd /c probevia mcp --project C:\Users\me\shop
```

That is for Windows. On macOS:

```sh
claude mcp add probevia -- probevia mcp --project /Users/me/shop
```

`claude mcp list` should say Connected.

### Set up other AI tools

Any AI tool that can start an MCP server over stdio can use `probevia mcp`. Change the path to your project.

With the desktop app and no `probevia` command, copy the text from the app and use its `command` and `args` instead.

**Codex.** On Windows, then on macOS:

```sh
codex mcp add probevia -- cmd /c probevia mcp --project C:\Users\me\shop
```

```sh
codex mcp add probevia -- probevia mcp --project /Users/me/shop
```

Check it with `/mcp` in Codex. The command writes to `~/.codex/config.toml`, which the Codex CLI, the IDE extension and the ChatGPT desktop app share ([Codex documentation](https://learn.chatgpt.com/docs/extend/mcp)). If Codex says that the server took too long to start, add `startup_timeout_sec = 30` under `[mcp_servers.probevia]` in that file.

**Grok Build.** On Windows, then on macOS:

```sh
grok mcp add probevia -- cmd /c probevia mcp --project C:\Users\me\shop
```

```sh
grok mcp add probevia -- probevia mcp --project /Users/me/shop
```

`grok mcp doctor probevia` should find 21 tools ([Grok Build documentation](https://docs.grok.com/build/features/mcp-servers)).

**Gemini CLI.** On Windows, then on macOS:

```sh
gemini mcp add --scope user probevia cmd -- /c probevia mcp --project C:\Users\me\shop
```

```sh
gemini mcp add --scope user probevia probevia -- mcp --project /Users/me/shop
```

`gemini mcp list` should say Connected. If it says Disabled, start `gemini` in that folder and choose to trust the folder first ([Gemini CLI documentation](https://geminicli.com/docs/tools/mcp-server)).

**Kiro.** Put the same JSON as for [Claude Desktop](#claude-desktop) in `~/.kiro/settings/mcp.json` for all folders, or in `.kiro/settings/mcp.json` for the open folder only. Kiro connects when you save the file. In the Kiro IDE, "Kiro: Open user MCP config (JSON)" in the Command Palette opens it ([Kiro documentation](https://kiro.dev/docs/mcp/configuration/)).

**Others.** A tool that is set up with `mcpServers` can use the [Claude Desktop](#claude-desktop) JSON. Its own documentation says where the file is.

### Try it on the demo shop

Start the shop with `node examples/demo-shop/server.mjs` and set `--project` to the full path of `examples/demo-shop`.

| Ask Claude                                                                        | What you should get                                                                                            |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Open the shop, search for หูฟัง, take a screenshot and tell me what you find        | Two products, หูฟังไร้สาย รุ่น A1 at 1290 baht and หูฟังครอบหู รุ่น B2 at 2490 baht, and the path of the picture         |
| Save what you just did as a test named ลองค้นหาหูฟัง with the tag draft, then run it | The file `tests/ลองค้นหาหูฟัง.probe.yaml` and 1 passed test                                                       |
| Run the tests in the failing folder and tell me which failed and why              | 2 failed tests: one expected สายชาร์จ but found หูฟังไร้สาย รุ่น A1, the other expected ใส่ตะกร้าแล้ว but found สินค้าหมด |

Tests that the AI saves have `needsReview: true` and no `expect` steps yet. Review them, add `expect`, then remove `needsReview`.

### What the AI can and cannot do

- **It opens only allowed domains.** By default these are the domains of your targets. Set your own with [`mcp.allowlist`](config.md#mcp). The rule covers pages, redirects, new windows and tests that the AI runs. It does not cover iframes, files that a page loads, or code in `*.probe.ts` files that calls an API. In Firefox and WebKit, a site at the end of a redirect may get the first request before the page is closed.
- **It cannot allow a domain for itself.** A site added with `add_target` stays closed until a person adds it to the allowlist. A project made with `create_project` stays closed until a person reviews it and restarts the MCP server.
- **It cannot run `shell` steps.** A person has to run tests that contain them.
- **Every call is logged** in `probevia-results/mcp-log/`, one file a day and one JSON line per call.
- **Secrets become `••••`** in answers and in the log. Have the AI type `${env.QA_PASSWORD}` from `.env` instead of the real password. A real value typed in a password field is saved as `${env.QA_PASSWORD}` in the test. A secret that you type in the chat stays in the chat.

### Fix problems

- **`probevia` not found, or `spawn probevia ENOENT`:** the app cannot find the command in its PATH. Use the full path instead of `probevia`, which `which probevia` shows on macOS and `where probevia` on Windows, then quit the app completely and open it again. On Windows, right after installing, restarting the app alone may be enough.
- **`probevia` is missing in Claude Desktop:** check that the JSON is valid and that you quit the app completely. Read `mcp-server-probevia.log`. On Windows it is in `%LOCALAPPDATA%\Claude\logs` or `%APPDATA%\Claude\logs`, on macOS in `~/Library/Logs/Claude`.
- **It stopped connecting after you changed the Node.js version:** with nvm, `probevia` runs on the version that is selected. Go back to 22.18, 24.11, or 26 and later, or run the installer again.
- **It says that no browser is installed, but one is:** if you set `PLAYWRIGHT_BROWSERS_PATH`, the app may not pass it on. Add it under `env`, next to `args`.
- **It says that the MCP server is off:** turn it on in the Settings of the app, or set `mcp.enabled` to `true`, and ask again.
- **A site is not allowed:** add its domain to `mcp.allowlist` and ask again. No restart is needed.
- **The project folder is not found:** use a full path after `--project`.
