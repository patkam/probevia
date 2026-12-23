import i18next from "i18next";
import { initReactI18next } from "react-i18next";

const th = {
  heading: "ผลการ run",
  language: "ภาษา",
  environment: "environment {{name}}",
  took: "ใช้เวลา {{time}}",
  allPassed: "ผ่านทั้งหมด {{count}} test",
  someFailed: "พัง {{failed}} จาก {{total}} test",
  flakyCount: "flaky {{count}}",
  flakyTest: "flaky: พังก่อน แล้วผ่านในรอบที่ {{attempt}}",
  attempts: "รอบก่อนหน้า",
  attempt: "รอบที่ {{attempt}}",
  lastAttempt: "step และภาพเป็นของรอบสุดท้าย (รอบที่ {{attempt}})",
  tests: "รายการ test",
  filter: "กรองตามผล",
  all: "ทั้งหมด ({{count}})",
  onlyFailed: "พัง ({{count}})",
  passed: "ผ่าน",
  failed: "พัง",
  skipped: "ข้าม",
  passedTest: "ผ่านทุก step",
  failedAt: "พังที่ step {{step}} จาก {{total}}",
  failedOutside: "พังนอก step",
  steps: "Step",
  phase: { beforeEach: "ก่อน test", afterEach: "หลัง test" },
  usedFallback: "ใช้ locator สำรอง {{locator}}",
  line: "ไฟล์",
  calledFrom: "เรียกจาก",
  stepCount: "{{count}} step",
  notRun: "ไม่ได้ run step นี้ เพราะมี step ก่อนหน้าพัง",
  sessionReused: "ไม่ได้ run step นี้ เพราะใช้ session ที่ login ไว้แล้ว",
  session: {
    created: "login ด้วย {{flow}} แล้วเก็บ session ไว้ให้ test ต่อไป",
    reused: "ใช้ session เดิมของ {{flow}}",
    renewed: "session เดิมของ {{flow}} ใช้ไม่ได้ จึง login ใหม่",
  },
  noScreenshot: {
    off: "ไม่มีภาพของ step นี้ เพราะตั้ง capture.screenshots เป็น off",
    "on-failure":
      "ไม่มีภาพของ step นี้ เพราะตั้งให้ถ่ายเฉพาะตอนพัง ถ้าอยากได้ทุก step ให้ตั้ง capture.screenshots เป็น every-step",
    "every-step": "ไม่มีภาพของ step นี้",
  },
  screenshotFailed: "ถ่ายภาพไม่ได้: {{reason}}",
  screenshotMissing:
    "ไม่พบไฟล์ {{path}} ให้ย้ายหรือส่ง report ไปทั้งโฟลเดอร์ เพราะภาพอยู่ในโฟลเดอร์ assets",
  downloads: "ไฟล์ที่ดาวน์โหลด",
  output: "ผลของคำสั่ง",
  exitCode: "exit code {{code}}",
  stopped: "ถูกปิดก่อนจบ",
  noOutput: "คำสั่งไม่ได้พิมพ์อะไร",
  automaticFailed: "ภาพตอนพัง",
  automaticAfter: "ภาพหลังจบ step",
  noSteps: "ไม่มี step ที่ได้ run",
};

const en: typeof th = {
  heading: "Run results",
  language: "Language",
  environment: "environment {{name}}",
  took: "took {{time}}",
  allPassed: "All tests passed ({{count}})",
  someFailed: "{{failed}} of {{total}} tests failed",
  flakyCount: "{{count}} flaky",
  flakyTest: "Flaky: failed first, then passed on attempt {{attempt}}",
  attempts: "Earlier attempts",
  attempt: "Attempt {{attempt}}",
  lastAttempt: "Steps and screenshots are from the last attempt ({{attempt}})",
  tests: "Tests",
  filter: "Filter by result",
  all: "All ({{count}})",
  onlyFailed: "Failed ({{count}})",
  passed: "Passed",
  failed: "Failed",
  skipped: "Skipped",
  passedTest: "Every step passed",
  failedAt: "Failed at step {{step}} of {{total}}",
  failedOutside: "Failed outside a step",
  steps: "Steps",
  phase: { beforeEach: "Before the test", afterEach: "After the test" },
  usedFallback: "Used the fallback locator {{locator}}",
  line: "File",
  calledFrom: "Called from",
  stepCount: "steps: {{count}}",
  notRun: "This step did not run because an earlier step failed",
  sessionReused:
    "This step did not run, because the test used the session already logged in",
  session: {
    created: "Logged in with {{flow}} and kept the session for later tests",
    reused: "Used the kept session of {{flow}}",
    renewed:
      "The kept session of {{flow}} no longer worked, so logged in again",
  },
  noScreenshot: {
    off: "No screenshot of this step, because capture.screenshots is off",
    "on-failure":
      "No screenshot of this step, because they are taken only on failure. Set capture.screenshots to every-step to get one for each step",
    "every-step": "No screenshot of this step",
  },
  screenshotFailed: "Could not take a screenshot: {{reason}}",
  screenshotMissing:
    "{{path}} was not found. Move or send the whole run folder, because screenshots are in its assets folder",
  downloads: "Downloaded files",
  output: "Command output",
  exitCode: "exit code {{code}}",
  stopped: "stopped before it ended",
  noOutput: "The command printed nothing",
  automaticFailed: "Screenshot at the failure",
  automaticAfter: "Screenshot after the step",
  noSteps: "No step ran",
};

export const languages = { th: "ไทย", en: "English" } as const;

i18next.use(initReactI18next).init({
  lng: "th",
  fallbackLng: "th",
  resources: { th: { translation: th }, en: { translation: en } },
  interpolation: { escapeValue: false },
});

export default i18next;
