import type { Locale } from "@probevia/ui/lib/locale";

const th = {
  title: "Probevia: ทดสอบเว็บได้ โดยไม่ต้องเขียนโค้ด",
  description:
    "เครื่องมือทดสอบเว็บแบบ open source สำหรับ QA นักพัฒนา และ AI อัด test จากการคลิก run ซ้ำได้ และเห็นสาเหตุเมื่อ test พัง",
  home: {
    h1: "ทดสอบเว็บได้ โดยไม่ต้องเขียนโค้ด",
    lead: "คลิกบนเว็บตามปกติ Probevia จะจดทุกขั้นเป็น test ที่ run ซ้ำได้ ถ้ามีอะไรพัง คุณจะเห็นภาพ video และสาเหตุเป็นภาษาคน",
    downloadFor: "Download สำหรับ",
    start: "เริ่มใน 5 นาที",
    small: "ฟรีและ open source ใช้บน Windows และ macOS ไม่ต้องสมัครบัญชี",
    waysTitle: "สามทางเข้า บน test ชุดเดียวกัน",
    waysLead:
      "QA อัด test ในแอป นักพัฒนาเปิดไฟล์เดียวกันใน git และ AI สั่ง run ได้ ทุกทางใช้ engine ตัวเดียว ผลจึงตรงกันเสมอ",
    ways: [
      [
        "สำหรับ QA",
        "แอป no-code",
        "อัด test จากการคลิก ชี้ element เพื่อตรวจค่า แก้ step เป็นภาษาคน แล้วกด run ดูผลพร้อม video",
      ],
      [
        "สำหรับนักพัฒนา",
        "CLI กับไฟล์ YAML",
        "test ที่ QA อัดเก็บเป็น YAML ใส่ git ได้ run ด้วย probevia run แล้วส่ง JUnit XML ให้ CI ของทีม",
      ],
      [
        "สำหรับ AI",
        "MCP server",
        "ให้ Claude หรือ AI ตัวอื่นสั่ง run test อ่านผล และร่าง test ใหม่ให้คนตรวจ สั่งได้เฉพาะเว็บที่คุณอนุญาต",
      ],
    ],
    inspectorCheck: "ตรวจข้อความ",
    failTitle: "test พังเมื่อไร คุณรู้ทันทีว่าเพราะอะไร",
    failLead:
      "ผลการ run บอกว่าพังที่ step ไหน หน้าเว็บตอนนั้นเป็นอย่างไร และ request ไหนตอบผิด ไม่ต้องเปิด log อ่านเอง",
    features: [
      ["Recorder", "คลิก พิมพ์ และเลือกบนเว็บตามปกติ ทุกอย่างกลายเป็น step ที่อ่านออก"],
      ["Inspector", "ชี้ element บนหน้าเว็บ แล้วเลือกว่าจะตรวจข้อความ ค่า หรือการแสดงผล"],
      [
        "Reusable steps",
        "อัด login ครั้งเดียว แล้วให้ทุก test เรียกใช้ พร้อม variable อย่าง ${email}",
      ],
      [
        "Data pool",
        "เก็บข้อมูลใช้ครั้งเดียวสำหรับ UAT เช่น coupon code แล้ว Probevia หยิบแถวที่ยังไม่ใช้ให้เอง",
      ],
      [
        "Network และ Storage",
        "ดู request ทุกตัวในแต่ละ step บันทึก HAR และดู localStorage กับ cookie หลังแต่ละ step",
      ],
      ["Dashboard", "pass rate test ที่พังบ่อย และสิ่งที่ควรดูก่อน ในหน้าเดียว"],
    ],
    localTitle: "ทุกอย่างอยู่ในเครื่องของคุณ",
    local: [
      ["run บนเครื่องคุณ", "ไม่ต้องมี server หรือ cloud ปิดเน็ตก็ยังทดสอบเว็บในวงแลนได้"],
      [
        "ใช้ Chrome หรือ Edge ที่มีอยู่",
        "ไม่ต้องโหลด browser เพิ่ม ถ้าต้องการ Firefox หรือ WebKit ก็โหลดได้จาก Settings",
      ],
      ["test เป็นไฟล์ YAML", "อ่านออก เก็บใน git ได้ และย้ายไปเครื่องอื่นได้ทั้งโฟลเดอร์"],
      ["ไม่ต้องสมัครบัญชี", "เปิดแอปแล้วใช้ได้เลย ไม่มีการเก็บข้อมูลของคุณ"],
    ],
    roadTitle: "จะไปทางไหนต่อ",
    road: [
      [
        "v1, ตอนนี้",
        "ทดสอบเว็บ",
        "แอป QA, CLI และ MCP สำหรับเว็บ ใช้บน Windows และ macOS",
      ],
      [
        "v2",
        "ทดสอบแอป desktop",
        "ทดสอบแอป Windows และ macOS ด้วย step แบบเดียวกับเว็บ",
      ],
      [
        "v3",
        "Probevia Cloud",
        "ทีมดูผลทุก run ในที่เดียว หา flaky test และแบ่ง run หลายเครื่อง หลัง login",
      ],
    ],
    ctaTitle: "ลองอัด test แรกของคุณวันนี้",
    ctaLead: "ใช้ Chrome หรือ Edge ที่มีอยู่แล้วในเครื่อง ไม่ต้องโหลด browser เพิ่ม",
  },
  download: {
    title: "Download Probevia",
    lead: "แอปสำหรับ QA ฟรีทั้ง Windows และ macOS",
    latest: "เวอร์ชันล่าสุด",
    released: "ออกเมื่อ",
    notes: "ดูว่ามีอะไรใหม่",
    matches: "ตรงกับเครื่องของคุณ",
    windows: "Windows",
    macos: "macOS",
    windowsNeeds: ["Windows 10 หรือ 11 แบบ 64-bit", "Chrome หรือ Edge ที่ติดตั้งไว้"],
    macosNeeds: ["macOS 14 ขึ้นไป", "Chrome หรือ Edge ที่ติดตั้งไว้"],
    files: {
      msi: "Installer (.msi)",
      exe: "Installer (.exe)",
      arm: "Apple silicon (.dmg)",
      intel: "Intel (.dmg)",
    },
    arch: { msi: "x64", exe: "x64", arm: "M1 ขึ้นไป", intel: "x64" },
    get: "Download",
    notYet: "ยังไม่มีไฟล์ของระบบนี้ในรุ่นนี้",
    devTitle: "สำหรับนักพัฒนา",
    devLead: "ใช้ CLI และ MCP server ได้โดยไม่ต้องลงแอป ต้องมี Node 22 ขึ้นไป",
    cli: "CLI",
    mcp: "MCP server",
    afterTitle: "ติดตั้งเสร็จแล้วทำอะไรต่อ",
    afterLead: "ทำตาม quick start อัด test แรกจนผ่านภายใน 5 นาที",
    macNote: "ครั้งแรกที่เปิดบน macOS ระบบจะถามสิทธิ์ให้แอปควบคุม browser ให้กดอนุญาต",
    older: "เวอร์ชันก่อนหน้าและ checksum อยู่ในหน้า GitHub Releases",
    none: "ยังไม่มีรุ่นที่ออกบน GitHub Releases ติดตามได้ที่หน้า GitHub ของ Probevia",
  },
  changelog: {
    title: "Changelog",
    lead: "สิ่งที่เปลี่ยนในแต่ละ version ดึงจาก release notes บน GitHub",
    latest: "ล่าสุด",
    preview: "รุ่นทดลอง",
    onGitHub: "ดูบน GitHub",
    none: "ยังไม่มีรุ่นที่ออก",
  },
  sample: "ตัวอย่าง",
  sampleNote: "ยังไม่มี release บน GitHub ข้อมูลรุ่นในหน้านี้เป็นตัวอย่างที่ใช้ตอนพัฒนาเว็บเท่านั้น",
};

export type Messages = typeof th;

const en: Messages = {
  title: "Probevia: test your website without writing code",
  description:
    "Open-source web testing for QA, developers and AI. Record tests by clicking, run them again, and see why a test failed.",
  home: {
    h1: "Test your website without writing code",
    lead: "Click through your site as usual and Probevia writes each action down as a test you can run again. When something breaks, you see a screenshot, a video and the reason in plain words.",
    downloadFor: "Download for",
    start: "Start in 5 minutes",
    small: "Free and open source. Runs on Windows and macOS with no account.",
    waysTitle: "Three ways in, one set of tests",
    waysLead:
      "QA records tests in the app, developers open the same files in git, and AI can run them. Every way uses the same engine, so results always match.",
    ways: [
      [
        "For QA",
        "The no-code app",
        "Record a test by clicking, point at an element to check it, edit steps in plain words, then run and watch the video.",
      ],
      [
        "For developers",
        "CLI and YAML files",
        "Recorded tests are saved as YAML you can keep in git. Run them with probevia run and hand JUnit XML to your CI.",
      ],
      [
        "For AI",
        "MCP server",
        "Let Claude or another AI run tests, read results and draft new tests for a person to review, only on sites you allow.",
      ],
    ],
    inspectorCheck: "check text",
    failTitle: "When a test fails, you know why right away",
    failLead:
      "The run shows which step failed, what the page looked like at that moment and which request answered wrong. No log digging.",
    features: [
      [
        "Recorder",
        "Click, type and choose on your site as usual. Every action becomes a step you can read.",
      ],
      [
        "Inspector",
        "Point at an element on the page and choose whether to check its text, value or visibility.",
      ],
      [
        "Reusable steps",
        "Record login once and call it from every test, with variables like ${email}.",
      ],
      [
        "Data pools",
        "Keep single-use UAT data such as coupon codes, and Probevia picks an unused row for each run.",
      ],
      [
        "Network and Storage",
        "See every request per step, save a HAR file, and check localStorage and cookies after each step.",
      ],
      [
        "Dashboard",
        "Pass rate, tests that fail often and what to look at first, on one screen.",
      ],
    ],
    localTitle: "Everything stays on your machine",
    local: [
      [
        "Runs on your computer",
        "No server or cloud needed. You can test intranet sites with no internet at all.",
      ],
      [
        "Uses your Chrome or Edge",
        "No extra browser download. Firefox or WebKit can be added from Settings.",
      ],
      [
        "Tests are YAML files",
        "Readable, git-friendly and easy to move to another computer as one folder.",
      ],
      ["No account", "Open the app and start. Nothing about you is collected."],
    ],
    roadTitle: "Where it goes next",
    road: [
      [
        "v1, now",
        "Web testing",
        "The QA app, CLI and MCP for websites, on Windows and macOS.",
      ],
      [
        "v2",
        "Desktop app testing",
        "Test Windows and macOS apps with the same kind of steps as the web.",
      ],
      [
        "v3",
        "Probevia Cloud",
        "Your team sees every run in one place, spots flaky tests and splits runs across machines, after sign-in.",
      ],
    ],
    ctaTitle: "Record your first test today",
    ctaLead:
      "Uses the Chrome or Edge you already have. No extra browser download.",
  },
  download: {
    title: "Download Probevia",
    lead: "The QA app is free on Windows and macOS.",
    latest: "Latest version",
    released: "Released",
    notes: "See what’s new",
    matches: "Matches your computer",
    windows: "Windows",
    macos: "macOS",
    windowsNeeds: ["Windows 10 or 11, 64-bit", "Chrome or Edge installed"],
    macosNeeds: ["macOS 14 or later", "Chrome or Edge installed"],
    files: {
      msi: "Installer (.msi)",
      exe: "Installer (.exe)",
      arm: "Apple silicon (.dmg)",
      intel: "Intel (.dmg)",
    },
    arch: { msi: "x64", exe: "x64", arm: "M1 or later", intel: "x64" },
    get: "Download",
    notYet: "No file for this system in this version yet",
    devTitle: "For developers",
    devLead:
      "Use the CLI and MCP server without installing the app. Needs Node 22 or later.",
    cli: "CLI",
    mcp: "MCP server",
    afterTitle: "After you install",
    afterLead:
      "Follow the quick start and get your first passing test in 5 minutes.",
    macNote:
      "The first time you open it on macOS, the system asks to let the app control your browser. Choose Allow.",
    older: "Older versions and checksums are on the GitHub Releases page.",
    none: "Nothing has been released on GitHub Releases yet. Follow Probevia on GitHub.",
  },
  changelog: {
    title: "Changelog",
    lead: "What changed in each version, pulled from GitHub release notes.",
    latest: "Latest",
    preview: "Preview",
    onGitHub: "View on GitHub",
    none: "Nothing released yet",
  },
  sample: "Sample",
  sampleNote:
    "There is no release on GitHub yet. Version details on this page are samples used only while building the site.",
};

export const messages: Record<Locale, Messages> = { th, en };
