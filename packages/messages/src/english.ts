export const english: Readonly<Record<string, string>> = {
  '"{0}" อยู่นอกโฟลเดอร์ของ project': '"{0}" is outside the project folder',
  '"{0}" ใช้เป็นข้อมูลทดสอบไม่ได้ ใช้ได้เฉพาะไฟล์ .csv และ .xlsx':
    '"{0}" cannot be used as test data. Only .csv and .xlsx files can',
  "ไม่พบไฟล์ข้อมูลทดสอบ {0}": "The test data file {0} was not found",
  "ไฟล์ข้อมูลทดสอบใหญ่กว่า 10 MB ให้แบ่งเป็นหลายไฟล์":
    "The test data file is larger than 10 MB. Split it into several files",
  'ชื่อคอลัมน์ "{0}" ใช้ไม่ได้ {1} เช่น {2}':
    'The column name "{0}" cannot be used. {1}, such as {2}',
  'ชื่อคอลัมน์ "{0}" ใช้ไม่ได้ {1}': 'The column name "{0}" cannot be used. {1}',
  'ชื่อคอลัมน์ "{0}" ซ้ำกัน': 'There are two columns named "{0}"',
  "ไฟล์นี้ว่าง บรรทัดแรกต้องเป็นชื่อคอลัมน์":
    "The file is empty. The first line must have the column names",
  "คอลัมน์ที่ {0} ไม่มีชื่อ": "Column {0} has no name",
  "มีมากกว่า {0} แถว ให้แบ่งเป็นหลายไฟล์":
    "There are more than {0} rows. Split them into several files",
  'แถวนี้มีค่ามากกว่าจำนวนคอลัมน์ ซึ่งมี {0} คอลัมน์ ค่าที่มีเครื่องหมายคั่นต้องอยู่ใน "..."':
    'This row has more values than the {0} columns. A value that contains the separator must be inside "..."',
  "sheet ใช้ได้กับไฟล์ .xlsx เท่านั้น": "sheet can only be used with .xlsx files",
  "บันทึกไม่ได้ เพราะไฟล์นี้เปิดอยู่ในโปรแกรมอื่น ให้ปิดก่อนแล้วลองใหม่":
    "The file could not be saved, because it is open in another program. Close it there and try again",
  'ไม่มีคอลัมน์ "{0}"{1}': 'There is no column "{0}".{1}',
  "ไม่มีข้อมูลแถวที่ {0}": "There is no data row {0}",
  "เพิ่มและลบแถวของไฟล์ .xlsx ได้ใน Excel เท่านั้น":
    "Rows of an .xlsx file can only be added and removed in Excel",
  "ไฟล์นี้มีสูตร ให้แก้ใน Excel เพื่อให้สูตรคำนวณใหม่":
    "This file has formulas. Edit it in Excel so that they are calculated again",
  "แก้ช่องนี้จากแอปไม่ได้ ให้แก้ใน Excel แทน":
    "The app cannot change this cell. Change it in Excel instead",
  "แถวที่ {0}": "Row {0}",
  "แถวที่ {0}: {1}": "Row {0}: {1}",
  'เครื่องหมาย " ในแถวนี้ไม่ครบคู่': 'A " in this row has no closing "',
  "ไฟล์นี้ขึ้นบรรทัดใหม่หลายแบบปนกัน ให้เปิดแล้วบันทึกใหม่":
    "The file mixes several kinds of line breaks. Open it and save it again",
  "อ่านไฟล์ Excel นี้ไม่ได้ ให้เปิดใน Excel แล้วบันทึกใหม่เป็น .xlsx โดยไม่ใส่รหัสผ่าน":
    "This Excel file could not be read. Open it in Excel and save it again as .xlsx without a password",
  "ไฟล์นี้ไม่มี sheet": "The file has no sheets",
  'ไม่มี sheet "{0}"{1} ที่มีคือ {2}': 'There is no sheet "{0}".{1} Available: {2}',
  "ช่อง {0}{1} เป็นสูตรที่ยังไม่มีผลหรือผลผิด ให้แก้ใน Excel แล้วบันทึก":
    "Cell {0}{1} is a formula with no result or an error. Fix it in Excel and save the file",
  "ไฟล์ข้อมูลทดสอบมีแต่ชื่อคอลัมน์ ต้องมีข้อมูลอย่างน้อย 1 แถว":
    "The test data file only has column names. It needs at least 1 row",
  "ทุก step ใน test นี้ถูกปิดไว้": "Every step in this test is turned off",
  "บันทึกไฟล์นี้จากแอปไม่ได้ ให้แก้ในไฟล์แทน":
    "The app cannot save this file. Edit the file instead",
  "test ที่เขียนเป็น TypeScript แก้ได้ในไฟล์เท่านั้น":
    "Tests written in TypeScript can only be edited in the file",
  'มีเว็บเป้าหมาย "{0}" อยู่แล้ว': 'The target "{0}" already exists',
  ยังไม่มี: "none yet",
  "เปิดได้เฉพาะ URL ที่ขึ้นต้นด้วย http:// หรือ https://":
    "Only URLs that start with http:// or https:// can be opened",
  'ไม่อนุญาตให้เปิด {0} โดเมนที่อนุญาตคือ {1} ถ้าต้องการใช้เว็บนี้ ให้เจ้าของ project เพิ่ม "{2}" ใน mcp.allowlist ของ probevia.config.yaml':
    'Opening {0} is not allowed. The allowed domains are {1}. To use this site, ask the project owner to add "{2}" to mcp.allowlist in probevia.config.yaml',
  'ไม่มี environment "{0}"{1} ที่มีคือ {2}':
    'There is no environment "{0}".{1} Available: {2}',
  "มีหลาย environment ให้เลือกด้วย --env หรือใส่ defaultEnv ที่มีคือ {0}":
    "There are several environments. Choose one with --env or set defaultEnv. Available: {0}",
  'ไม่มีเว็บเป้าหมาย "{0}" ใน targets{1}':
    'There is no target "{0}" in targets.{1}',
  '"{0}" ดูเป็นค่าลับ ให้ย้ายไป .env แล้วเรียกด้วย "${env.NAME}"':
    '"{0}" looks like a secret. Move it to .env and use "${env.NAME}" instead',
  'เลือก environment "{0}" ไม่ได้ เพราะไม่พบ {1}':
    'The environment "{0}" cannot be used, because {1} was not found',
  "ไม่พบ {0} ใช้ค่าเริ่มต้นแทน": "{0} was not found, so the defaults are used",
  "ไม่พบไฟล์ config {0}": "The config file {0} was not found",
  "ffmpeg จบด้วย code {0}": "ffmpeg ended with code {0}",
  "ไม่พบ ffmpeg": "ffmpeg was not found",
  '"{0}" ไม่ใช่ URL ต้องขึ้นต้นด้วย http:// หรือ https://':
    '"{0}" is not a URL. It must start with http:// or https://',
  "มี project อยู่แล้ว ใช้ --force ถ้าต้องการเขียนทับ":
    "A project already exists here. Use --force to overwrite it",
  "ไฟล์ .probe.ts ต้อง run ด้วยคำสั่ง probevia run":
    "A .probe.ts file must be run with probevia run",
  'test ต้องมีฟังก์ชัน เช่น test("ชื่อ", async (p) => { ... })':
    'test needs a function, such as test("name", async (p) => { ... })',
  "{0} ต้องมีฟังก์ชัน เช่น {1}(async (p) => { ... })":
    "{0} needs a function, such as {1}(async (p) => { ... })",
  '"{0}" ใช้กับแอป desktop ซึ่งเวอร์ชันนี้ยังไม่รองรับ':
    '"{0}" is for desktop apps, which this version does not support yet',
  " (เรียกจาก {0})": " (called from {0})",
  "{0} ไม่ใช่ test file ต้องลงท้ายด้วย {1}":
    "{0} is not a test file. The name must end with {1}",
  " หรือ ": " or ",
  "{0} หรือ {1}": "{0} or {1}",
  'ระยะเวลา "{0}" ใช้ไม่ได้': 'The duration "{0}" is not valid',
  'variable "{0}" ยังไม่มีค่า เพราะ step ที่เก็บค่านี้ไม่ได้ run':
    'The variable "{0}" has no value, because the step that saves it did not run',
  "reusable steps เรียกวนกลับ: {0}":
    "The reusable steps call themselves in a loop: {0}",
  'ไม่มี reusable steps "{0}" ใน {1}/{2} ที่มีคือ {3}':
    'There are no reusable steps "{0}" in {1}/.{2} Available: {3}',
  'reusable steps "{0}" ไม่รับค่า "{1}"{2}':
    'The reusable steps "{0}" do not take a value "{1}".{2}',
  'reusable steps "{0}" ต้องได้ค่า "{1}" ให้ใส่ใน with':
    'The reusable steps "{0}" need a value "{1}". Add it under with',
  "ไม่มีโฟลเดอร์ {0}": "There is no folder {0}",
  โฟลเดอร์นี้ว่าง: "The folder is empty",
  " และอีก {0}": " and {0} more",
  "{0} และอีก {1}": "{0} and {1} more",
  "ในโฟลเดอร์นี้มี {0}{1}": "The folder has {0}{1}",
  'ไม่พบ "{0}" ใน {1}': '"{0}" was not found in {1}',
  "{0} ซึ่งไม่ใช่ไฟล์ข้อความ": "{0}, which is not a text file",
  "{0} ซึ่งเป็นไฟล์ว่าง": "{0}, which is an empty file",
  '{0} เนื้อหาเริ่มด้วย "{1}"': '{0}. The content starts with "{1}"',
  "{0} มีขนาด {1} byte": "{0} is {1} bytes",
  "{0} แต่คาดว่าไม่น้อยกว่า {1} byte": "{0}, but expected at least {1} bytes",
  "{0} แต่คาดว่าไม่เกิน {1} byte": "{0}, but expected at most {1} bytes",
  "sha256 ของ {0} คือ {1} แต่คาดว่า {2}":
    "The sha256 of {0} is {1}, but expected {2}",
  "ไม่พบไฟล์ {0} {1}": "The file {0} was not found. {1}",
  "คาดว่าไม่มี {0} แต่มีอยู่": "Expected {0} not to exist, but it does",
  "{0} เป็นโฟลเดอร์ ไม่ใช่ไฟล์": "{0} is a folder, not a file",
  "{0} (รอ {1} ms)": "{0} (waited {1} ms)",
  "ไม่ได้เก็บเนื้อหา เพราะใหญ่เกิน 1 MB":
    "The content was not kept, because it is larger than 1 MB",
  "ไม่ได้เก็บเนื้อหา เพราะมีค่าลับอยู่ในไฟล์":
    "The content was not kept, because the file holds a secret",
  "เก็บไฟล์ที่ดาวน์โหลดได้เฉพาะตอน run test":
    "Downloaded files can be kept only while running a test",
  "browser นี้อ่านหน้าเว็บให้ AI ไม่ได้":
    "This browser cannot read the page for the AI",
  'ไม่มีเว็บเป้าหมาย "{0}"{1} ที่มีคือ {2}':
    'There is no target "{0}".{1} Available: {2}',
  "ไม่รู้ว่าเป็นเว็บไหน ใส่ target ใน test หรือใช้ URL เต็ม":
    "The site is not known. Set target in the test or use a full URL",
  'keepSession: ไม่มี reusable steps "{0}"{1}':
    'keepSession: there are no reusable steps "{0}".{1}',
  "เรียก p.{0} หลัง test จบแล้ว": "p.{0} was called after the test had ended",
  'ไม่พบผลของการ run "{0}"': 'The results of run "{0}" were not found',
  "อ่านผลของการ run นี้ไม่ได้": "The results of this run cannot be read",
  "บันทึกประวัติการ run ไม่ได้: {0}": "The run history could not be saved: {0}",
  "history.db มาจาก Probevia รุ่นใหม่กว่า ให้อัปเดต Probevia":
    "history.db comes from a newer version of Probevia. Update Probevia",
  "บันทึก video ไม่ได้: {0}": "The video could not be recorded: {0}",
  "แปลงเป็น MP4 ไม่ได้ ({0})": "it could not be converted to MP4 ({0})",
  "เก็บ video เป็น WebM เพราะ{0}": "The video was kept as WebM, because {0}",
  "บันทึก network ไม่ได้: {0}": "The network could not be recorded: {0}",
  "ไม่พบโฟลเดอร์ {0}": "The folder {0} was not found",
  "เปิดคำสั่งไม่ได้: {0}": "The command could not be started: {0}",
  "คำสั่งไม่จบใน {0} ms จึงถูกปิด":
    "The command did not end within {0} ms, so it was stopped",
  "ถูกปิดด้วย {0}": "was stopped by {0}",
  "จบด้วย exit code {0}": "ended with exit code {0}",
  "คำสั่ง{0} แต่คาดว่า exit code {1}":
    "The command {0}, but expected exit code {1}",
  'คำสั่งไม่ได้พิมพ์ค่าใน stdout จึงเก็บเป็น "{0}" ไม่ได้':
    'The command printed nothing to stdout, so nothing can be saved as "{0}"',
  ' หมายถึง "{0}" ใช่ไหม': ' Did you mean "{0}"?',
  " เช่น {0}: ...": ", such as {0}: ...",
  "step ต้องมีชื่อและค่า{0}": "A step needs a name and a value{0}",
  'field "{0}" ใช้ใน step "{1}" ไม่ได้{2}':
    'The field "{0}" cannot be used in the step "{1}".{2}',
  'step "{0}" ไม่รู้จัก{1}': 'Unknown step "{0}".{1}',
  "step ต้องมีคำสั่งหนึ่งอย่าง เช่น click": "A step needs one command, such as click",
  "หนึ่ง step มีได้คำสั่งเดียว แต่เจอ {0} ให้แยกเป็นคนละ step":
    "A step can have only one command, but found {0}. Split them into separate steps",
  'ชื่อ test "{0}" ซ้ำกันในไฟล์นี้':
    'The test name "{0}" is used more than once in this file',
  "ไม่มี test ในไฟล์ ให้เรียก test หรือ defineTest จาก @probevia/test":
    "The file has no test. Call test or defineTest from @probevia/test",
  " ใช้ได้เฉพาะ syntax ที่ลบ type แล้วเป็น JavaScript เช่น ใช้ object แทน enum":
    " Only syntax that becomes JavaScript once its types are removed can be used, such as an object instead of an enum",
  "{0} ใช้ได้เฉพาะ syntax ที่ลบ type แล้วเป็น JavaScript เช่น ใช้ object แทน enum":
    "{0} Only syntax that becomes JavaScript once its types are removed can be used, such as an object instead of an enum",
  "โหลดไฟล์ไม่ได้: {0}{1}": "The file could not be loaded: {0}{1}",
  "TypeScript ผิดรูปแบบ: {0}": "Invalid TypeScript: {0}",
  ข้อความ: "text",
  ตัวเลข: "a number",
  จำนวนเต็ม: "a whole number",
  "true หรือ false": "true or false",
  "รายการ (ขึ้นต้นแต่ละข้อด้วย -)": "a list (start each item with -)",
  "ชุดของ field": "a set of fields",
  ' ใส่เครื่องหมายคำพูดครอบ เช่น "{0}"': '. Put it in quotes, such as "{0}"',
  '{0} ใส่เครื่องหมายคำพูดครอบ เช่น "{1}"': '{0}. Put it in quotes, such as "{1}"',
  "ต้องเป็น{0}{1}": "Must be {0}{1}",
  "ต้องเป็น {0}": "Must be {0}",
  ต้องไม่ว่าง: "Must not be empty",
  "ต้องไม่น้อยกว่า {0}": "Must be at least {0}",
  "ต้องไม่เกิน {0}": "Must be at most {0}",
  "ชื่อ{0}": "The name is not valid: {0}",
  ค่านี้ใช้ไม่ได้: "This value is not valid",
  'field "{0}" ใช้ตรงนี้ไม่ได้': 'The field "{0}" cannot be used here',
  'field "{0}" ไม่รู้จัก{1}': 'Unknown field "{0}".{1}',
  'ต้องมี field "{0}"': 'The field "{0}" is required',
  "ต้องมี field ใดหนึ่งใน {0}": "One of these fields is required: {0}",
  "เครื่องนี้ตั้ง {0} ใน environment variable ไว้แล้ว และค่านั้นถูกใช้แทนค่าใน .env":
    "This computer already sets {0} as an environment variable, and that value is used instead of the one in .env",
  'environment ชื่อ "{0}" เก็บค่าลับแยกไม่ได้ เพราะใช้เป็นชื่อไฟล์ .env ที่ไม่ขึ้น git ไม่ได้':
    'The environment "{0}" cannot keep its own secrets, because its name cannot be used for an .env file that stays out of git',
  'ไม่มี environment "{0}"': 'There is no environment "{0}"',
  'มี environment "{0}" อยู่แล้ว': 'There is already an environment "{0}"',
  "มีไฟล์ {0} อยู่แล้ว ย้ายหรือลบไฟล์นั้นก่อน":
    "The file {0} already exists. Move or delete it first",
  'ค่าของ "{0}" เรียกค่าอื่นอยู่ จึงเปลี่ยนเป็นค่าลับไม่ได้ พิมพ์ค่าจริงแทนก่อน':
    'The value of "{0}" uses other values, so it cannot become a secret. Type the real value first',
  "เขียนค่าของ {0} ลงไฟล์นี้ไม่ได้ เปิดไฟล์แล้วแก้เอง":
    "The value of {0} cannot be written to this file. Open the file and edit it yourself",
  "ไม่พบค่าของ env.{0} ตั้งใน .env หรือ environment variable ของเครื่อง":
    "env.{0} has no value. Set it in .env or in the environment variables of this computer",
  'variable "{0}" เขียนไม่ถูกรูปแบบ': 'The variable "{0}" is not written correctly',
  'variable "{0}" ไม่มีค่า{1}': 'The variable "{0}" has no value.{1}',
  "หยุด run ก่อนจบ": "The run was stopped before the end",
  "เกินเวลา {0} ms": "Took longer than {0} ms",
  ' ใส่เครื่องหมายคำพูดครอบ variable ที่อยู่ใน { } เช่น "${name}"':
    ' Put quotes around a variable inside { }, such as "${name}"',
  '{0} ใส่เครื่องหมายคำพูดครอบ variable ที่อยู่ใน { } เช่น "${name}"':
    '{0} Put quotes around a variable inside { }, such as "${name}"',
  "YAML ผิดรูปแบบ: {0}{1}": "Invalid YAML: {0}{1}",
  "ไม่มีไฟล์ที่ดาวน์โหลดจาก step ก่อนหน้า":
    "The steps before this one downloaded no file",
  "ไม่เสร็จใน {0} ms": "did not finish within {0} ms",
  "ไม่สำเร็จ: {0}": "failed: {0}",
  'ดาวน์โหลด "{0}" {1}': 'The download of "{0}" {1}',
  "ไม่พบ {0} ในเครื่องนี้ ให้ลง {1} หรือโหลด Chromium จากหน้าตั้งค่าของแอป หรือด้วยคำสั่ง probevia install-browsers chromium แล้วเลือก browser นั้นแทน":
    "{0} was not found on this computer. Install {1}, or download Chromium in the app's settings or with probevia install-browsers chromium, and choose that browser instead",
  "ยังไม่ได้ลง {0} ให้โหลดจากหน้าตั้งค่าของแอป หรือด้วยคำสั่ง probevia install-browsers {1} หรือเลือก browser อื่น":
    "{0} is not installed. Download it in the app's settings or with probevia install-browsers {1}, or choose another browser",
  "{0} ค้างตอนเปิดหน้าใหม่ รอแล้ว {1} วินาที":
    "{0} got stuck while opening a new page, after {1} seconds",
  "เปิด {0} ไม่ได้: {1}": "{0} could not be opened: {1}",
  "มี element อื่นบังอยู่": "another element covers it",
  "element ถูกซ่อนอยู่": "the element is hidden",
  "element ถูกปิดใช้งานอยู่ (disabled)": "the element is disabled",
  "element แก้ไขไม่ได้ (readonly)": "the element is read-only",
  ไม่มีตัวเลือกนี้ในรายการ: "the list does not have this option",
  "เจอ {0} element ที่ตรงกัน ระบุ locator ให้เหลือตัวเดียว":
    "{0} elements match. Make the locator match only one",
  'คาดว่ามีคำว่า "{0}" แต่เจอ "{1}"':
    'Expected it to contain "{0}", but found "{1}"',
  'คาดว่าเป็น "{0}" แต่เจอ "{1}"': 'Expected "{0}", but found "{1}"',
  "อย่างน้อย {0}": "at least {0}",
  "ไม่เกิน {0}": "at most {0}",
  "คาดว่ามี {0} รายการ แต่เจอ {1}": "Expected {0} items, but found {1}",
  " และ ": " and ",
  "{0} และ {1}": "{0} and {1}",
  "element หายไประหว่างตรวจ": "The element disappeared during the check",
  "คาดว่าไม่เห็น {0} แต่ยังเห็นอยู่": "Expected {0} not to be visible, but it still is",
  "มี element นี้แต่ถูกซ่อนอยู่": "The element exists but is hidden",
  "ไม่พบ element {0}": "The element {0} was not found",
  'คาดว่า URL มี "{0}" แต่เจอ "{1}"':
    'Expected the URL to contain "{0}", but found "{1}"',
  'คาดว่า URL ตรงกับ /{0}/ แต่เจอ "{1}"':
    'Expected the URL to match /{0}/, but found "{1}"',
  'คาดว่า URL เป็น "{0}" แต่เจอ "{1}"': 'Expected the URL "{0}", but found "{1}"',
  "iframe (ใช้ element ข้างในไม่ได้)":
    "iframe (the elements inside cannot be used)",
  '"{0}" (เลือกอยู่)': '"{0}" (selected)',
  'step "{0}" ยัง run ไม่ได้ในเวอร์ชันนี้':
    'The step "{0}" cannot run in this version yet',
  "กด {0} ไม่ได้: {1}": "{0} could not be pressed: {1}",
  "ไม่พบไฟล์ {0}": "The file {0} was not found",
  "ไม่รู้ว่าเป็นเว็บไหน ใส่ target ใน test หรือย้าย step นี้ไปหลัง goto":
    "The site is not known. Set target in the test or move this step after goto",
  'ตั้ง cookie "{0}" ไม่ได้: {1}': 'The cookie "{0}" could not be set: {1}',
  'ตั้ง cookie "{0}" ไม่ได้: browser ไม่รับค่านี้':
    'The cookie "{0}" could not be set: the browser rejected the value',
  "คาดว่ามีค่า แต่ไม่พบ": "Expected a value, but there is none",
  "คาดว่าไม่มีค่า แต่เจอ {0}": "Expected no value, but found {0}",
  ไม่พบค่า: "found no value",
  "เจอ {0}": "found {0}",
  "คาดว่ามีคำว่า {0} แต่{1}": "Expected it to contain {0}, but {1}",
  "คาดว่าเป็น {0} แต่{1}": "Expected {0}, but {1}",
  "ต้องมีหน่วย เช่น {0}s หรือ {1}ms": "Add a unit, such as {0}s or {1}ms",
  "ต้องเป็นแบบ 500ms, 5s หรือ 1m": "Must look like 500ms, 5s or 1m",
  "ใช้ได้เฉพาะตัวอักษรไทยหรืออังกฤษ ตัวเลข และ _ และห้ามขึ้นต้นด้วยตัวเลข":
    "use only Thai or English letters, numbers and _, and do not start with a number",
  "ต้องเป็น window หรือเลขคู่แบบ 1280x720":
    "Must be window or even numbers such as 1280x720",
  "ต้องเป็น false หรือรายการชื่อ reusable steps เช่น [login]":
    "Must be false or a list of reusable steps, such as [login]",
  "ต้องเป็นโดเมน เช่น shop.example.com, *.staging.example.com หรือ localhost:3000":
    "Must be a domain, such as shop.example.com, *.staging.example.com or localhost:3000",
  "ต้องมี min หรือ max": "min or max is required",
  "ต้องมี exists, sizeMin, sizeMax, contains หรือ sha256":
    "exists, sizeMin, sizeMax, contains or sha256 is required",
  "exists: false ใช้คู่กับการตรวจอื่นไม่ได้":
    "exists: false cannot be used with other checks",
  "sizeMin ต้องไม่เกิน sizeMax": "sizeMin must not be larger than sizeMax",
  "ใช้ชื่อปุ่ม Control, Meta, Alt หรือ ControlOrMeta (Ctrl บน Windows และ Cmd บน macOS)":
    "Use the key names Control, Meta, Alt or ControlOrMeta (Ctrl on Windows and Cmd on macOS)",
  '"{0}" ไม่ใช่ไฟล์ reusable steps ใน flows/':
    '"{0}" is not a reusable steps file in flows/',
  "ลบ reusable steps นี้ไม่ได้ เพราะยังถูกเรียกใช้ใน {0}":
    "These reusable steps cannot be deleted, because they are still used in {0}",
  "ยังลบไม่ได้ เพราะอ่านบางไฟล์ไม่ได้ จึงไม่รู้ว่าไฟล์นั้นเรียกใช้อยู่ไหม แก้ไฟล์นี้ก่อน":
    "Not deleted, because some files cannot be read and may use these steps. Fix those files first",
  "ลบ reusable steps นี้ไม่ได้ เพราะยังอยู่ใน keepSession":
    "These reusable steps cannot be deleted, because they are listed in keepSession",
  '"{0}" อยู่นอกโฟลเดอร์ tests/': '"{0}" is outside the tests/ folder',
  "แก้ชื่อของ test ที่เขียนเป็น TypeScript ได้ในไฟล์เท่านั้น":
    "The name of a TypeScript test can be changed only in its file",
  "ทำสำเนา test ที่เขียนเป็น TypeScript ในแอปไม่ได้ ให้คัดลอกไฟล์แล้วแก้ชื่อในไฟล์":
    "A TypeScript test cannot be duplicated in the app. Copy the file and change the name in it",
  "export test ที่เขียนเป็น TypeScript ในแอปไม่ได้ ให้คัดลอกไฟล์พร้อมไฟล์ที่ import เอง":
    "The app cannot export a test written in TypeScript. Copy its file and the files it imports yourself",
  "ไฟล์นี้ใหญ่เกินไป import ได้ไม่เกิน {0} ไฟล์ และรวมกันไม่เกิน {1} MB":
    "This file is too large. An import can have up to {0} files and {1} MB in all",
  "เปิดไฟล์ .zip นี้ไม่ได้ ไฟล์อาจเสีย":
    "This .zip file could not be opened. It may be damaged",
  "import ได้เฉพาะไฟล์ .yaml, .yml และ .zip":
    "Only .yaml, .yml and .zip files can be imported",
  "ไม่มี test ที่ import ได้ในไฟล์ที่เลือก":
    "The chosen files have no tests that can be imported",
  "เก็บทั้งคู่ไม่ได้ เพราะเปลี่ยนชื่อในไฟล์นี้จากแอปไม่ได้ ให้เลือกข้ามหรือเขียนทับแทน":
    "Both cannot be kept, because the app cannot change the names inside this file. Choose to skip or replace it instead",
  '"{0}" ไม่ใช่ test file': '"{0}" is not a test file',
  "แก้ tag ของ test ที่เขียนเป็น TypeScript ได้ในไฟล์เท่านั้น":
    "The tags of a TypeScript test can be changed only in its file",
  'มีไฟล์ {0} อยู่ในชุด "{1}" แล้ว': 'The suite "{1}" already has a file named {0}',
  "browser ที่ใช้ลองปิดไปแล้ว": "The browser used for trying it is closed",
  "browser นี้ run ทีละ step ไม่ได้": "This browser cannot run step by step",
  "ไม่ได้หยุดรออยู่ที่ step ไหน": "The test is not waiting at a step",
  ลองได้ตอนที่หยุดรออยู่เท่านั้น: "You can only try it while the test is waiting",
  "browser นี้อัดการใช้งานไม่ได้": "This browser cannot record what you do",
  "ใส่ URL ที่จะเริ่มแบบเต็ม เช่น https://shop.example.com":
    "Enter the full start URL, such as https://shop.example.com",
  "มี browser ซ้ำกัน": "The same browser is listed more than once",
  "ใช้ได้เฉพาะตัวอักษรไทยหรืออังกฤษ ตัวเลข _ และ -":
    "use only Thai or English letters, numbers, _ and -",
  จำนวนช่องไม่เท่ากับหัวตาราง:
    "This row does not have the same number of cells as the header",
  "CSV ผิดรูปแบบ ตรวจเครื่องหมายคำพูดในไฟล์":
    "The CSV is not valid. Check the quotation marks in the file",
  'มีคอลัมน์ "{0}" ซ้ำกัน': 'The column "{0}" is listed more than once',
  'ไม่มี pool "{0}" ใน environment นี้{1} ที่มีคือ {2}':
    'There is no pool "{0}" in this environment.{1} Available: {2}',
  'pool "{0}" ไม่มีคอลัมน์ "{1}"{2} ที่มีคือ {3}':
    'The pool "{0}" has no column "{1}".{2} Available: {3}',
  'คอลัมน์ไม่ตรงกับ pool "{0}" ที่มีคือ {1}':
    'The columns do not match the pool "{0}", which has: {1}',
  'ชื่อ pool "{0}" ใช้ไม่ได้ {1}': 'The pool name "{0}" cannot be used: {1}',
  อ่านไฟล์นี้ไม่ได้: "The file could not be read",
  "run นี้ยังทำงานอยู่ หยุดก่อนแล้วค่อยคืนแถว":
    "This run is still going. Stop it before you release its rows",
  'pool "{0}" ใน environment "{1}" มีแถวว่างไม่พอ ต้องใช้ {2} แถว เหลือ {3} แถว ขาดอีก {4} แถว':
    'The pool "{0}" in the environment "{1}" does not have enough free rows. Needed: {2}, free: {3}, missing: {4}',
  'ไฟล์ของ pool "{0}" ถูกแก้ระหว่าง run ให้ run ใหม่':
    'The file of the pool "{0}" was changed during the run. Run again',
  "ไม่ได้ run ซ้ำครบทุกรอบ เพราะไม่เหลือแถวว่างในข้อมูลใช้ครั้งเดียว":
    "The test was not retried every time, because a data pool has no free row left",
  'ใช้ "{0}" ได้เฉพาะใน step ของ test':
    '"{0}" can be used only in the steps of a test',
  "text ใช้ได้เมื่อ answer เป็น accept":
    "text can only be used when answer is accept",
  "regular expression นี้เขียนไม่ถูก": "This regular expression is not valid",
  'ใช้ pool "{0}" ได้เฉพาะตอน run test':
    'The pool "{0}" can only be used while a test runs',
  'ไม่มีค่า "{0}"{1} ที่มีคือ {2}': 'There is no value "{0}".{1} Available: {2}',
  "เว็บไม่ได้เปิดกล่องข้อความหลัง step นี้":
    "The website did not open a message box after this step",
  "กล่องข้อความ: {0}": "Message box: {0}",
  "{0}: เก็บค่าจากช่องรหัสผ่านไม่ได้":
    "{0}: The value of a password field cannot be kept",
  "{0}: ไม่มีข้อความให้เก็บ": "{0}: There is no text to keep",
  '{0}: ไม่พบส่วนที่ตรงกับ /{1}/ ใน "{2}"': '{0}: Nothing matches /{1}/ in "{2}"',
  "ไม่มีแท็บที่ {0} ตอนนี้เปิดอยู่ {1} แท็บ": "There is no tab {0}. Open tabs: {1}",
  "ปิดแท็บนี้ไม่ได้ เพราะเหลือแท็บเดียว":
    "This tab cannot be closed, because it is the only one left",
  "ต้องเป็น off หรือ { resetState: false }":
    "Must be off or { resetState: false }",
  "mockvia.url ต้องเป็น URL เต็ม เช่น {0}":
    "mockvia.url must be a full URL, such as {0}",
  "mockvia.intercept ต้องขึ้นต้นด้วย http://, https:// หรือ ** เช่น https://api.example.com/** หรือ **/login":
    "mockvia.intercept must start with http://, https:// or **, such as https://api.example.com/** or **/login",
  "step mock และ expectMock ใช้ได้เมื่อเปิดใช้ mockvia ใน probevia.config.yaml":
    "The steps mock and expectMock need mockvia to be on in probevia.config.yaml",
  'ไม่มี {0} "{1}" ใน Mockvia{2} ที่มีคือ {3}':
    'Mockvia has no {0} "{1}".{2} Available: {3}',
  "response ของ mock {0} ชื่อ": "response of the mock {0} called",
  "matcher ของ mock {0} ชื่อ": "matcher of the mock {0} called",
  "Mockvia ตอบ HTTP {0}: {1}": "Mockvia answered HTTP {0}: {1}",
  "ต่อ Mockvia ที่ {0} ไม่ได้ ให้เปิด project ใน Mockvia แล้วกดเริ่ม mock server หรือสั่ง mockvia serve ถ้าใช้ port อื่นให้แก้ mockvia.url ใน probevia.config.yaml":
    "Mockvia at {0} could not be reached. Open the project in Mockvia and start its mock server, or run mockvia serve. If it uses another port, change mockvia.url in probevia.config.yaml",
  "ต่อ Mockvia ที่ {0} ไม่ได้ ให้ตรวจว่า mockvia.url ถูกต้อง เครื่องนี้เข้า network ของ server ได้ และ server เปิดอยู่":
    "Mockvia at {0} could not be reached. Check that mockvia.url is right, that this computer can reach the network of the server, and that the server is running",
  "Mockvia ที่ {0} ต้องใช้ token ให้ใส่ในหน้าตั้งค่าของแอป Probevia หรือตั้ง {1} ใน .env แล้วใส่ mockvia.token: ${env.{2}} ใน probevia.config.yaml":
    "Mockvia at {0} needs a token. Enter it on the Settings page of the Probevia app, or set {1} in .env and add mockvia.token: ${env.{2}} to probevia.config.yaml",
  "token ของ Mockvia ที่ {0} ไม่ถูกต้อง ให้ขอ token ล่าสุดจากคนที่ดูแล server แล้วใส่ใหม่":
    "The token of Mockvia at {0} is wrong. Ask the person who runs the server for the latest token and enter it again",
  "token ของ Mockvia ใช้ไม่ได้ ต้องเป็นตัวอักษรอังกฤษ ตัวเลข และเครื่องหมาย ไม่มีเว้นวรรค ให้คัดลอกมาใหม่":
    "The token of Mockvia cannot be used. It must have only English letters, digits and symbols, without spaces. Copy it again",
  "ต้องอ่านจาก environment variable เช่น ${env.MOCKVIA_TOKEN} ห้ามใส่ token ลงในไฟล์นี้":
    "must be read from an environment variable, such as ${env.MOCKVIA_TOKEN}. Do not write the token in this file",
  "Mockvia ที่ {0} เป็นรุ่นเก่าที่ไม่มี session ให้คนที่ดูแล server อัปเดต Mockvia ก่อน เพื่อไม่ให้ test ของแต่ละคนทับกัน":
    "Mockvia at {0} is an older version without sessions. Ask the person who runs the server to update Mockvia first, so that the tests of different people do not disturb each other",
  "Mockvia ที่ {0} บอกว่า mock server อยู่ที่ {1} ซึ่งเครื่องอื่นเข้าไม่ได้ ให้คนที่ดูแล server ตั้ง --public-url":
    "Mockvia at {0} says that its mock server is at {1}, which other computers cannot reach. Ask the person who runs the server to set --public-url",
  "ต่อ mock server ของ Mockvia ที่ {0} ไม่ได้ ให้คนที่ดูแล server ตรวจว่าเปิด port นี้ และ --public-url ถูกต้อง":
    "The mock server of Mockvia at {0} could not be reached. Ask the person who runs the server to check that this port is open and that --public-url is right",
  "mock server ของ Mockvia ที่ {0} ต้องใช้ token ของ mock ซึ่ง Probevia ยังส่งให้ไม่ได้ ให้คนที่ดูแล server เอา --mock-token ออก":
    "The mock server of Mockvia at {0} needs a token for the mocks, which Probevia cannot send yet. Ask the person who runs the server to remove --mock-token",
  "Mockvia มี response ที่ตั้งค้างไว้ก่อน run คือ {0} แต่ test ไม่ได้ response นี้ เพราะแต่ละ test ใช้ session ของตัวเอง ถ้าต้องการ ให้ใส่ step mock ใน test":
    "Mockvia already had responses set before the run: {0}. The tests do not get them, because each test uses a session of its own. To use them, add a mock step to the test",
  "Mockvia รุ่นนี้ไม่มี session จึงยัง run ได้ทีละชุด ถ้ามี run อื่นใช้ Mockvia ตัวนี้พร้อมกัน step mock จะเปลี่ยน response ของกันและกัน":
    "This version of Mockvia has no sessions, so only one run can use it at a time. If another run uses this Mockvia at the same time, their mock steps change the responses of each other",
  "{0} ไม่ใช่ control API ของ Mockvia ให้ตรวจ mockvia.url ใน probevia.config.yaml":
    "{0} is not the control API of Mockvia. Check mockvia.url in probevia.config.yaml",
  'Mockvia ใช้ preset "{0}" อยู่ก่อน run test จะได้ response ตาม preset นี้':
    'Mockvia already used the preset "{0}" before the run. Tests get the responses of this preset',
  "Mockvia มี response ที่ตั้งค้างไว้ก่อน run คือ {0} test จะได้ response ตามนี้":
    "Mockvia already had responses set before the run: {0}. Tests get these responses",
  'test "{0}" ผ่านโดยใช้ response ที่ไม่ตรงกับ API จริงแล้ว ตามผลตรวจล่าสุดของ Mockvia: {1}':
    'The test "{0}" passed with responses that no longer match the real API, according to the latest check in Mockvia: {1}',
  "อ่าน coverage ของ mock ไม่ได้: {0}": "The mock coverage could not be read: {0}",
  "step {0} ใช้ไม่ได้ เพราะ test นี้ตั้ง mockvia: off":
    "The step {0} cannot be used, because this test sets mockvia: off",
  "step {0} ใช้ไม่ได้ เพราะยังไม่ได้เปิดใช้ mockvia ใน probevia.config.yaml":
    "The step {0} cannot be used, because mockvia is not on in probevia.config.yaml",
  'ไม่มี request ถึง mock "{0}" (รอ {1} ms)':
    'No request reached the mock "{0}" (waited {1} ms)',
  'ไม่มี request ถึง mock "{0}" ที่มี {1} (รอ {2} ms)':
    'No request reached the mock "{0}" with {1} (waited {2} ms)',
  'คาดว่ามี request ที่ตรงถึง mock "{0}" {1} ครั้ง แต่มี {2} ครั้ง':
    'Expected matching requests to the mock "{0}": {1}, but found: {2}',
  "{0}\nmock นี้ยังไม่ได้รับ request": "{0}\nThis mock has not received any request",
  "request ที่ mock นี้ได้รับ": "Requests that this mock received",
  "mock server ของ Mockvia ที่ {0} หยุดระหว่าง test ให้กดเริ่มใหม่ใน Mockvia":
    "The mock server of Mockvia at {0} stopped during the test. Start it again in Mockvia",
  "ไม่มี mock ของ {0} {1} ใน Mockvia และตั้ง mockvia.strict ไว้":
    "Mockvia has no mock for {0} {1}, and mockvia.strict is on",
  'mock "{0}" ไม่มี matcher ที่ตรงกับ {1} {2} และตั้ง mockvia.strict ไว้':
    'The mock "{0}" has no matcher for {1} {2}, and mockvia.strict is on',
  "ไม่รู้ว่า request นี้ตรงกับ mock ไหน เพราะ log ของ Mockvia ถูกล้าง ให้เปิด matchHeader ใน mockvia.yaml":
    "The mock of this request is unknown, because the log of Mockvia was cleared. Turn on matchHeader in mockvia.yaml",
};
