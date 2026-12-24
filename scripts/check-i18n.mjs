import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "apps/desktop/src");
const appTexts = join(source, "i18n");
const catalogs = [
  { folder: appTexts, slot: /\{\{(\w+)\}\}/g },
  { folder: join(root, "apps/web/src/messages"), slot: /\{(\w+)\}/g },
  { folder: join(root, "apps/docs/src/messages"), slot: /\{(\w+)\}/g },
];
const pluralSuffix = /_(zero|one|two|few|many|other)$/;
const problems = [];

function readTexts(tree, prefix = "") {
  return Object.entries(tree).flatMap(([name, value]) => {
    if (Array.isArray(value)) return [];
    return typeof value === "string"
      ? [[`${prefix}${name}`.replace(pluralSuffix, ""), value]]
      : readTexts(value, `${prefix}${name}.`);
  });
}

async function readCatalog(folder, language, file) {
  const text = await readFile(join(folder, language, file), "utf8");
  return new Map(readTexts(JSON.parse(text)));
}

const slotsOf = (slot, text = "") =>
  [...text.matchAll(slot)]
    .map(([, name]) => name)
    .sort()
    .join(", ");

async function checkCatalog({ folder, slot }) {
  const name = relative(root, folder);
  const [thai, english] = await Promise.all(
    ["th", "en"].map((language) => readdir(join(folder, language))),
  );
  for (const file of new Set([...thai, ...english])) {
    if (!thai.includes(file) || !english.includes(file)) {
      problems.push(`${name}/${file}: ต้องมีทั้งใน th/ และ en/`);
      continue;
    }
    const [th, en] = await Promise.all([
      readCatalog(folder, "th", file),
      readCatalog(folder, "en", file),
    ]);
    for (const key of new Set([...th.keys(), ...en.keys()])) {
      if (!th.get(key)?.trim()) problems.push(`${name}/th/${file}: ไม่มี ${key}`);
      else if (!en.get(key)?.trim())
        problems.push(`${name}/en/${file}: ไม่มี ${key}`);
      else if (slotsOf(slot, th.get(key)) !== slotsOf(slot, en.get(key))) {
        problems.push(`${name}/${file}: ช่องใส่ค่าของ ${key} ไม่ตรงกัน`);
      } else if (/\p{Script=Thai}/u.test(en.get(key))) {
        problems.push(`${name}/en/${file}: ${key} ยังเป็นภาษาไทย`);
      }
    }
  }
}

async function checkSource() {
  const entries = await readdir(source, {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => !file.startsWith(appTexts));
  for (const file of files) {
    const lines = (await readFile(file, "utf8")).split("\n");
    lines.forEach((line, index) => {
      if (/\p{Script=Thai}/u.test(line)) {
        const place = `${relative(root, file)}:${index + 1}`;
        problems.push(`${place}: ย้ายข้อความไปไว้ใน i18n`);
      }
    });
  }
}

await Promise.all([...catalogs.map(checkCatalog), checkSource()]);
for (const problem of problems) console.error(problem);
process.exitCode = problems.length > 0 ? 1 : 0;
