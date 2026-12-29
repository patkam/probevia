// @vitest-environment jsdom
import { type Step, stepNameOf, stepNames } from "@probevia/schema";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { StepText } from "../src/features/tests/step-text.js";
import { startI18n } from "../src/i18n/index.js";

afterEach(cleanup);

const save = { role: "button", name: "Save" };
const mail = { label: "Email" };

const sentences: [Step, string, string][] = [
  [{ goto: "/cart" }, "เปิดหน้า /cart", "Open /cart"],
  [{ click: save }, "คลิกปุ่ม Save", "Click the button Save"],
  [{ doubleClick: save }, "ดับเบิลคลิกปุ่ม Save", "Double-click the button Save"],
  [
    { hover: { role: "img", name: "Logo" } },
    "เลื่อนเมาส์ไปที่ img Logo",
    "Hover over the img Logo",
  ],
  [
    { type: { into: mail, text: "{{x}} <b>" } },
    "พิมพ์ {{x}} <b> ในช่อง Email",
    "Type {{x}} <b> in the field Email",
  ],
  [
    { type: { into: { placeholder: "Find" }, text: "" } },
    "ล้างค่าในช่อง Find",
    "Clear the field Find",
  ],
  [{ press: "Enter" }, "กดปุ่ม Enter", "Press Enter"],
  [{ press: { key: "Tab" } }, "กดปุ่ม Tab", "Press Tab"],
  [
    { press: { key: "Tab", into: mail } },
    "กดปุ่ม Tab ในช่อง Email",
    "Press Tab in the field Email",
  ],
  [
    { select: { from: { css: "#size" }, option: ["S", "M"] } },
    "เลือก S, M ใน element #size",
    "Select S, M in the element #size",
  ],
  [
    { upload: { into: mail, files: "a.png" } },
    "เลือกไฟล์ a.png ในช่อง Email",
    "Upload a.png to the field Email",
  ],
  [{ wait: "2s" }, "รอ 2s", "Wait 2s"],
  [
    { wait: { for: { text: "Done" } } },
    "รอจนเห็นข้อความ Done",
    "Wait until the text Done is visible",
  ],
  [
    { wait: { for: { testId: "spin" }, state: "hidden" } },
    "รอจน test id spin หายไป",
    "Wait until test id spin is gone",
  ],
  [{ screenshot: "Home" }, "ถ่ายภาพหน้าจอ Home", "Take screenshot Home"],
  [
    { screenshot: { name: "Home", area: "fullPage" } },
    "ถ่ายภาพหน้าจอ Home",
    "Take screenshot Home",
  ],
  [{ use: "login" }, "เรียกใช้ขั้นตอน login", "Use steps login"],
  [
    { download: "a.csv" },
    "เก็บไฟล์ที่ดาวน์โหลดเป็น a.csv",
    "Save the download as a.csv",
  ],
  [
    { file: { path: "report.csv", expect: { exists: true, sizeMin: 1 } } },
    "ตรวจว่าไฟล์ report.csv มีอยู่และไม่ว่าง",
    "Check that file report.csv exists and is not empty",
  ],
  [
    { file: { path: "report.csv", expect: { exists: true } } },
    "ตรวจว่าไฟล์ report.csv มีอยู่",
    "Check that file report.csv exists",
  ],
  [
    { file: { path: "report.csv", expect: { exists: false } } },
    "ตรวจว่าไม่มีไฟล์ report.csv ",
    "Check that file report.csv does not exist",
  ],
  [
    { file: { path: "report.csv", expect: { sizeMin: 9 } } },
    "ตรวจว่าไฟล์ report.csv มีขนาดอย่างน้อย 9 byte",
    "Check that file report.csv is at least 9 bytes",
  ],
  [
    { file: { path: "report.csv", expect: { sizeMax: 9 } } },
    "ตรวจว่าไฟล์ report.csv มีขนาดไม่เกิน 9 byte",
    "Check that file report.csv is at most 9 bytes",
  ],
  [
    { file: { path: "report.csv", expect: { sizeMin: 1, sizeMax: 9 } } },
    "ตรวจว่าไฟล์ report.csv มีขนาด 1 ถึง 9 byte",
    "Check that file report.csv is 1 to 9 bytes",
  ],
  [
    {
      file: {
        path: "report.csv",
        expect: { sizeMin: 1, contains: "id", sha256: "ab" },
      },
    },
    "ตรวจว่าไฟล์ report.csv มีอยู่และไม่ว่าง · ตรวจว่าไฟล์ report.csv มีข้อความ id · ตรวจว่าไฟล์ report.csv มี SHA-256 เป็น ab",
    "Check that file report.csv exists and is not empty \u00b7 Check that file report.csv contains id \u00b7 Check that file report.csv has SHA-256 ab",
  ],
  [
    { file: { path: "${lastDownload}", expect: { contains: "id" } } },
    "ตรวจว่าไฟล์ที่ดาวน์โหลดล่าสุดมีข้อความ id",
    "Check that the latest download contains id",
  ],
  [{ shell: { run: "ls" } }, "รันคำสั่ง ls", "Run command ls"],
  [
    { dialog: "dismiss" },
    "กดยกเลิกในกล่องข้อความที่ step ถัดไปเปิด",
    "Click Cancel in the message box that the next step opens",
  ],
  [
    { dialog: { answer: "accept", text: "a", message: "b" } },
    "กรอก a แล้วกดตกลงในกล่องข้อความที่ step ถัดไปเปิด · ตรวจว่ากล่องข้อความเขียนว่า b",
    "Type a and click OK in the message box that the next step opens · Check that the message box says b",
  ],
  [
    { dialog: { answer: "accept", message: { equals: "b" } } },
    "กดตกลงในกล่องข้อความที่ step ถัดไปเปิด · ตรวจว่ากล่องข้อความเขียนว่า b",
    "Click OK in the message box that the next step opens · Check that the message box says b",
  ],
  [
    { dialog: { answer: "dismiss", message: { contains: "b" } } },
    "กดยกเลิกในกล่องข้อความที่ step ถัดไปเปิด · ตรวจว่ากล่องข้อความมีคำว่า b",
    "Click Cancel in the message box that the next step opens · Check that the message box contains b",
  ],
  [
    { dialog: { answer: "accept", text: "" } },
    "กดตกลงในกล่องข้อความที่ step ถัดไปเปิด",
    "Click OK in the message box that the next step opens",
  ],
  [{ tab: 2 }, "ไปที่แท็บที่ 2", "Go to tab 2"],
  [{ tab: "close" }, "ปิดแท็บนี้", "Close this tab"],
  [
    { read: { from: mail, saveAs: "a" } },
    "เก็บค่าจากช่อง Email เป็นตัวแปร a",
    "Keep the value of the field Email as the variable a",
  ],
  [
    { read: { from: mail, saveAs: "a", match: "[0-9]+" } },
    "เก็บส่วนที่ตรงกับ [0-9]+ จากช่อง Email เป็นตัวแปร a",
    "Keep what matches [0-9]+ in the field Email as the variable a",
  ],
  [
    { storage: { type: "cookie", key: "a", value: "hidden", set: true } },
    "ตั้งค่า cookie a = hidden",
    "Set cookie a = hidden",
  ],
  [
    { storage: { type: "cookie", key: "a", expect: { exists: true } } },
    "ตรวจว่ามี cookie a",
    "Check that cookie a exists",
  ],
  [
    { storage: { type: "cookie", key: "a", expect: { exists: false } } },
    "ตรวจว่าไม่มี cookie a",
    "Check that cookie a does not exist",
  ],
  [
    { storage: { type: "cookie", key: "a", expect: { equals: "b" } } },
    "ตรวจว่า cookie a เท่ากับ b",
    "Check that cookie a is b",
  ],
  [
    { storage: { type: "cookie", key: "a", expect: { contains: "b" } } },
    "ตรวจว่า cookie a มีคำว่า b",
    "Check that cookie a contains b",
  ],
  [
    { storage: { type: "cookie", key: "a", remove: true } },
    "ลบ cookie a",
    "Remove cookie a",
  ],
  [
    { storage: { type: "cookie", clear: true } },
    "ล้าง cookie ทั้งหมด",
    "Clear all cookie",
  ],
  [{ expect: { url: "/a" } }, "ตรวจว่า URL คือ /a", "Check that the URL is /a"],
  [
    { expect: { url: { equals: "/a" } } },
    "ตรวจว่า URL คือ /a",
    "Check that the URL is /a",
  ],
  [
    { expect: { url: { contains: "a" } } },
    "ตรวจว่า URL มี a",
    "Check that the URL contains a",
  ],
  [
    { expect: { url: { matches: "a+" } } },
    "ตรวจว่า URL ตรงกับรูปแบบ a+",
    "Check that the URL matches a+",
  ],
  [
    { expect: { text: "Hello" } },
    "ตรวจว่าเห็นข้อความ Hello",
    "Check that the text Hello is visible",
  ],
  [
    { expect: { role: "status", hidden: true } },
    "ตรวจว่าไม่เห็น status",
    "Check that the status is hidden",
  ],
  [
    { expect: { ...save, text: "Go", value: { contains: "x" } } },
    "ตรวจว่าปุ่ม Save มีข้อความตรงกับ Go · ตรวจว่าค่าในปุ่ม Save มีคำว่า x",
    "Check that the button Save has the text Go · Check that the value of the button Save contains x",
  ],
  [
    { expect: { ...mail, text: { equals: "a" }, value: "b" } },
    "ตรวจว่าช่อง Email มีข้อความตรงกับ a · ตรวจว่าช่อง Email มีค่า b",
    "Check that the field Email has the text a · Check that the field Email has the value b",
  ],
  [
    { expect: { testId: "row", count: 2 } },
    "ตรวจว่ามี test id row 2 รายการ",
    "Check that there are 2 of test id row",
  ],
  [
    { expect: { testId: "row", count: { min: 1 } } },
    "ตรวจว่ามี test id row อย่างน้อย 1 รายการ",
    "Check that there are at least 1 of test id row",
  ],
  [
    { expect: { testId: "row", count: { max: 3 } } },
    "ตรวจว่ามี test id row ไม่เกิน 3 รายการ",
    "Check that there are at most 3 of test id row",
  ],
  [
    { expect: { testId: "row", count: { min: 1, max: 3 }, visible: true } },
    "ตรวจว่ามี test id row 1 ถึง 3 รายการ · ตรวจว่าเห็น test id row",
    "Check that there are 1 to 3 of test id row · Check that test id row is visible",
  ],
  [
    { mock: { route: "post-login", response: "error-500" } },
    "ให้ mock post-login ตอบ error-500",
    "Make mock post-login answer error-500",
  ],
  [
    { mock: { preset: "down" } },
    "ให้ Mockvia ใช้ preset down",
    "Use the Mockvia preset down",
  ],
  [
    { expectMock: { route: "post-login" } },
    "ตรวจว่ามี request ถึง mock post-login",
    "Check that a request reached mock post-login",
  ],
  [
    {
      expectMock: {
        route: "post-login",
        response: "ok-200",
        matcher: "right",
        body: { user: "a" },
        query: { page: 1 },
        times: 2,
      },
    },
    "ตรวจว่ามี request ถึง mock post-login 2 ครั้ง · ได้ response ok-200 · ตรงกับ matcher right · ส่ง user, page ตามที่กำหนด",
    "Check how many requests reached mock post-login: 2 · with response ok-200 · through matcher right · sending the expected user, page",
  ],
];

it.each(["th", "en"] as const)("writes every step in %s", async (language) => {
  await startI18n(language);
  const shown = sentences.map(([step]) => {
    const { container } = render(<StepText step={step} />);
    return container.textContent;
  });
  expect(shown).toEqual(
    sentences.map(([, th, en]) => (language === "th" ? th : en)),
  );
});

it("has a sentence for every step of the format", () => {
  const named = new Set(sentences.map(([step]) => stepNameOf(step)));
  expect(named).toEqual(new Set(stepNames));
});
