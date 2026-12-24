import type { Locale } from "./locale";

export const navKeys = ["home", "docs", "download", "changelog"] as const;

export type NavKey = (typeof navKeys)[number];

const th = {
  nav: {
    home: "หน้าแรก",
    docs: "Docs",
    download: "Download",
    changelog: "Changelog",
  },
  menu: "เมนู",
  language: "ภาษา",
  skip: "ข้ามไปที่เนื้อหา",
  copy: "คัดลอก",
  copied: "คัดลอกแล้ว",
  choose: "เลือกภาษา",
  foot: {
    tag: "เครื่องมือทดสอบเว็บแบบ open source สำหรับ QA นักพัฒนา และ AI",
    product: "Product",
    learn: "เรียนรู้",
    community: "Community",
    license: "MIT license",
    issues: "แจ้งปัญหาบน GitHub",
    discussions: "GitHub Discussions",
  },
};

export type ChromeText = typeof th;

const en: ChromeText = {
  nav: {
    home: "Home",
    docs: "Docs",
    download: "Download",
    changelog: "Changelog",
  },
  menu: "Menu",
  language: "Language",
  skip: "Skip to content",
  copy: "Copy",
  copied: "Copied",
  choose: "Choose a language",
  foot: {
    tag: "Open-source web testing for QA, developers and AI",
    product: "Product",
    learn: "Learn",
    community: "Community",
    license: "MIT license",
    issues: "Report an issue on GitHub",
    discussions: "GitHub Discussions",
  },
};

export const chromeText: Record<Locale, ChromeText> = { th, en };
