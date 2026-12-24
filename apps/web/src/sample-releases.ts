import type { Release } from "./releases";

const mb = (value: number) => Math.round(value * 1024 * 1024);

const base = "https://github.com/patkam/probevia/releases";

export function sampleReleases(): Release[] {
  return [
    {
      version: "1.0.0",
      date: "2027-03-02",
      url: `${base}/tag/v1.0.0`,
      preview: false,
      notes: {
        th: "### มีอะไรใหม่\n\n- แอปสำหรับ QA บน Windows และ macOS: Recorder, Inspector, step editor และ Dashboard\n- Data pools สำหรับข้อมูล UAT ใช้ครั้งเดียว\n- tab Network พร้อม Save HAR และ tab Storage ในผลการ run\n- MCP server พร้อม allowlist และ log\n\n### แก้ไข\n\n- Recorder จับการพิมพ์ภาษาไทยครบทุกตัวอักษร",
        en: "### New\n\n- QA app on Windows and macOS: Recorder, Inspector, step editor and Dashboard\n- Data pools for single-use UAT data\n- Network tab with Save HAR, and a Storage tab in run results\n- MCP server with allowlist and log\n\n### Fixed\n\n- Recorder captures every Thai character while typing",
      },
      assets: [
        { name: "Probevia_1.0.0_x64_en-US.msi", url: `${base}`, size: mb(118) },
        { name: "Probevia_1.0.0_x64-setup.exe", url: `${base}`, size: mb(116) },
        { name: "Probevia_1.0.0_aarch64.dmg", url: `${base}`, size: mb(124) },
        { name: "Probevia_1.0.0_x64.dmg", url: `${base}`, size: mb(127) },
      ],
    },
    {
      version: "0.9.0",
      date: "2027-02-10",
      url: `${base}/tag/v0.9.0`,
      preview: false,
      notes: {
        th: "### มีอะไรใหม่\n\n- Reusable steps พร้อม variable และจำการ login ไว้ทั้งรอบ\n- download screenshot และ video หรือทั้งหมดเป็น .zip\n\n### เปลี่ยน\n\n- ค่าเริ่มต้นใช้ Chrome หรือ Edge ที่มีในเครื่อง Chromium, Firefox และ WebKit โหลดเพิ่มได้\n\n### แก้ไข\n\n- run ที่ยกเลิกกลางคันไม่ค้างในประวัติ",
        en: "### New\n\n- Reusable steps with variables and keep-login for the whole run\n- Download screenshots and video, or everything as a .zip\n\n### Changed\n\n- Uses the installed Chrome or Edge by default. Chromium, Firefox and WebKit are optional downloads.\n\n### Fixed\n\n- Cancelled runs no longer stay stuck in history",
      },
      assets: [],
    },
    {
      version: "0.8.0",
      date: "2027-01-20",
      url: `${base}/tag/v0.8.0`,
      preview: false,
      notes: {
        th: "### มีอะไรใหม่\n\n- CLI: `probevia init` และ `probevia run` พร้อม HTML report และ JUnit XML\n- รูปแบบ test file YAML ร่างแรก",
        en: "### New\n\n- CLI: `probevia init` and `probevia run` with HTML report and JUnit XML\n- First draft of the YAML test file format",
      },
      assets: [],
    },
  ];
}
