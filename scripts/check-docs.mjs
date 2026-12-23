import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const docs = (await readdir(join(root, "docs")))
  .filter((name) => name.endsWith(".md"))
  .map((name) => join("docs", name));
const files = ["README.md", "README.th.md", ...docs];
const problems = [];

const exists = (path) =>
  stat(path).then(
    () => true,
    () => false,
  );

async function checkSnippets(file, text) {
  const blocks = text.matchAll(/^```\w+ (\S+)\n([\s\S]*?)^```$/gm);
  for (const [, path, snippet] of blocks) {
    const source = await readFile(join(root, path), "utf8").catch(() => "");
    if (source !== snippet) {
      problems.push(`${file}: ตัวอย่างโค้ดไม่ตรงกับ ${path}`);
    }
  }
}

async function checkLinks(file, text) {
  const links = text.matchAll(/\]\((?!https?:|#)([^)#\s]+)(?:#[^)]*)?\)/g);
  for (const [, link] of links) {
    if (!(await exists(resolve(root, dirname(file), link)))) {
      problems.push(`${file}: ไม่มีไฟล์ที่ลิงก์ไป ${link}`);
    }
  }
}

for (const file of files) {
  const text = (await readFile(join(root, file), "utf8")).replace(
    /\r\n/g,
    "\n",
  );
  await checkSnippets(file, text);
  await checkLinks(file, text);
}

for (const problem of problems) console.error(problem);
process.exitCode = problems.length > 0 ? 1 : 0;
