import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "apps/desktop/src");
const catalogs = join(source, "i18n");
const pluralSuffix = /_(zero|one|two|few|many|other)$/;
const problems = [];

function readTexts(tree, prefix = "") {
  return Object.entries(tree).flatMap(([name, value]) =>
    typeof value === "string"
      ? [[`${prefix}${name}`.replace(pluralSuffix, ""), value]]
      : readTexts(value, `${prefix}${name}.`),
  );
}

async function readCatalog(language, file) {
  const text = await readFile(join(catalogs, language, file), "utf8");
  return new Map(readTexts(JSON.parse(text)));
}

const slotsOf = (text = "") =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)]
    .map(([, name]) => name)
    .sort()
    .join(", ");

async function checkCatalogs() {
  const [thai, english] = await Promise.all(
    ["th", "en"].map((language) => readdir(join(catalogs, language))),
  );
  for (const file of new Set([...thai, ...english])) {
    if (!thai.includes(file) || !english.includes(file)) {
      problems.push(`${file}: ต้องมีทั้งใน th/ และ en/`);
      continue;
    }
    const [th, en] = await Promise.all([
      readCatalog("th", file),
      readCatalog("en", file),
    ]);
    for (const key of new Set([...th.keys(), ...en.keys()])) {
      if (!th.get(key)?.trim()) problems.push(`th/${file}: ไม่มี ${key}`);
      else if (!en.get(key)?.trim()) problems.push(`en/${file}: ไม่มี ${key}`);
      else if (slotsOf(th.get(key)) !== slotsOf(en.get(key))) {
        problems.push(`${file}: ช่องใส่ค่าของ ${key} ไม่ตรงกัน`);
      } else if (/\p{Script=Thai}/u.test(en.get(key))) {
        problems.push(`en/${file}: ${key} ยังเป็นภาษาไทย`);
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
    .filter((file) => !file.startsWith(catalogs));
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

await Promise.all([checkCatalogs(), checkSource()]);
for (const problem of problems) console.error(problem);
process.exitCode = problems.length > 0 ? 1 : 0;
