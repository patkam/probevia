import type { Locale } from "@probevia/ui/lib/locale";

export const docIds = [
  "quick-start",
  "record",
  "check",
  "data",
  "reuse",
  "results",
  "glossary",
  "faq",
  "cli",
  "yaml",
  "mcp",
  "ci",
] as const;

export type DocId = (typeof docIds)[number];

export type Section = "qa" | "dev";

export type DocPage = {
  id: DocId;
  section: Section;
  minutes: number;
  drawn: boolean;
  title: Record<Locale, string>;
  summary: Record<Locale, string>;
};

const page = (
  id: DocId,
  section: Section,
  minutes: number,
  drawn: boolean,
  th: [string, string],
  en: [string, string],
): DocPage => ({
  id,
  section,
  minutes,
  drawn,
  title: { th: th[0], en: en[0] },
  summary: { th: th[1], en: en[1] },
});

export const docPages: DocPage[] = [
  page(
    "quick-start",
    "qa",
    5,
    true,
    ["อัด test แรกใน 5 นาที", "ติดตั้งแอป สร้าง project อัดการค้นหาสินค้า แล้ว run จนผ่าน"],
    [
      "Record your first test in 5 minutes",
      "Install the app, create a project, record a product search and run it until it passes",
    ],
  ),
  page(
    "record",
    "qa",
    3,
    true,
    ["อัดและแก้ step", "อัดเพิ่ม ลบ ย้าย หรือแก้ค่าของ step โดยไม่ต้องอัดใหม่ทั้ง test"],
    [
      "Record and edit steps",
      "Add, remove, move or change steps without recording the whole test again",
    ],
  ),
  page(
    "check",
    "qa",
    3,
    true,
    [
      "ตรวจผลบนหน้าเว็บ",
      "ใช้ Inspector บอก Probevia ว่าหน้าเว็บต้องเป็นอย่างไร test จึงจะผ่าน",
    ],
    [
      "Check what the page shows",
      "Use the Inspector to tell Probevia what the page must show for the test to pass",
    ],
  ),
  page(
    "data",
    "qa",
    4,
    true,
    [
      "ใช้ข้อมูลหลายชุด",
      "run test เดียวกับหลาย keyword หรือหลาย account และใช้ data pool สำหรับข้อมูลใช้ครั้งเดียว",
    ],
    [
      "Use many sets of data",
      "Run one test with many keywords or accounts, and use data pools for single-use data",
    ],
  ),
  page(
    "reuse",
    "qa",
    3,
    true,
    ["Reusable steps", "อัด login ครั้งเดียว แล้วให้ทุก test เรียกใช้"],
    ["Reusable steps", "Record login once and call it from every test"],
  ),
  page(
    "results",
    "qa",
    4,
    true,
    [
      "อ่านผลเมื่อ test พัง",
      "หา step ที่พัง ดูภาพ video Network และ Storage แล้วแก้ให้ผ่าน",
    ],
    [
      "Read a failed run",
      "Find the failing step, look at screenshots, video, Network and Storage, then fix it",
    ],
  ),
  page(
    "glossary",
    "qa",
    2,
    false,
    ["คำศัพท์", "ความหมายของคำที่เจอในแอป"],
    ["Glossary", "What the words in the app mean"],
  ),
  page(
    "faq",
    "qa",
    4,
    false,
    ["แก้ปัญหาที่เจอบ่อย", "test ผ่านบ้างพังบ้าง หา element ไม่เจอ หรือ browser ไม่เปิด"],
    [
      "Common problems",
      "Tests that pass and fail at random, elements not found, or a browser that won’t open",
    ],
  ),
  page(
    "cli",
    "dev",
    3,
    false,
    ["ติดตั้งและใช้ CLI", "probevia init, probevia run และตัวเลือกที่ใช้บ่อย"],
    [
      "Install and use the CLI",
      "probevia init, probevia run and common options",
    ],
  ),
  page(
    "yaml",
    "dev",
    5,
    false,
    ["รูปแบบ test file (YAML)", "โครงของไฟล์ step ทุกชนิด และ variable"],
    [
      "Test file format (YAML)",
      "File structure, every step type and variables",
    ],
  ),
  page(
    "mcp",
    "dev",
    3,
    false,
    ["ใช้กับ Claude ผ่าน MCP", "ตั้ง MCP server ให้ AI run test อ่านผล และร่าง test"],
    [
      "Use with Claude over MCP",
      "Set up the MCP server so AI can run tests, read results and draft tests",
    ],
  ),
  page(
    "ci",
    "dev",
    2,
    false,
    ["ใส่ใน CI", "run บน GitHub Actions, GitLab CI หรือ Jenkins ด้วย JUnit XML"],
    ["Add to CI", "Run on GitHub Actions, GitLab CI or Jenkins with JUnit XML"],
  ),
];

export function isDocId(value: unknown): value is DocId {
  return docIds.some((id) => id === value);
}

export function docPage(id: DocId): DocPage {
  return docPages.find((doc) => doc.id === id) as DocPage;
}

export function neighbours(id: DocId): { previous?: DocPage; next?: DocPage } {
  const index = docPages.findIndex((doc) => doc.id === id);
  return { previous: docPages[index - 1], next: docPages[index + 1] };
}
