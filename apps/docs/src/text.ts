import type { Locale } from "@probevia/ui/lib/locale";

const th = {
  title: "Docs",
  metaTitle: "Probevia Docs",
  lead: "เริ่มจากสิ่งที่อยากทำ แต่ละหน้าสอนเรื่องเดียว อ่านจบได้ในไม่กี่นาที",
  search: "ค้นหาใน docs",
  qa: "ใช้แอป",
  qaNote: "สำหรับ QA ไม่ต้องเขียนโค้ด",
  dev: "สำหรับนักพัฒนา",
  devNote: "CLI, YAML และ MCP",
  previous: "ก่อนหน้า",
  next: "ถัดไป",
  readTime: (minutes: number) => `อ่าน ${minutes} นาที`,
  none: "ไม่พบหน้าที่ตรงกับคำค้น",
  jump: "ไปที่หน้า",
  drawn: "ภาพในหน้านี้วาดจำลองหน้าจอแอป",
  edit: "แก้หน้านี้บน GitHub",
  back: "กลับไปเว็บหลักของ Probevia",
  tip: "เคล็ดลับ",
  note: "ข้อควรรู้",
};

export type DocsText = typeof th;

const en: DocsText = {
  title: "Docs",
  metaTitle: "Probevia Docs",
  lead: "Start from what you want to do. Each page teaches one thing and takes a few minutes.",
  search: "Search docs",
  qa: "Using the app",
  qaNote: "For QA, no coding needed",
  dev: "For developers",
  devNote: "CLI, YAML and MCP",
  previous: "Previous",
  next: "Next",
  readTime: (minutes: number) => `${minutes} min read`,
  none: "No pages match your search",
  jump: "Go to page",
  drawn: "Pictures on this page are drawings of the app",
  edit: "Edit this page on GitHub",
  back: "Back to the Probevia website",
  tip: "Tip",
  note: "Good to know",
};

export const docsText: Record<Locale, DocsText> = { th, en };
