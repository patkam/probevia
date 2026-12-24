import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Language } from "@probevia/ui";
import type { Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parse } from "yaml";
import type { PageName } from "./pages";
import { minutesToRead } from "./reading-time";
import { textOf } from "./text-of";

const folder = join(process.cwd(), "content/docs");
const examples = join(process.cwd(), "../../examples");

export interface Page {
  name: PageName;
  title: string;
  description: string;
  body: string;
  tree: Root;
  minutes: number;
}

const readText = (file: string) =>
  readFileSync(file, "utf8").replace(/\r\n/g, "\n");

export const readExample = (file: string) => readText(join(examples, file));

export function readPage(language: Language, name: PageName): Page {
  const text = readText(join(folder, language, `${name}.mdx`));
  const [, header = "", body = ""] =
    /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? [];
  const { title, description } = parse(header) as Record<string, string>;
  if (!title || !description) {
    throw new Error(`${language}/${name}.mdx ต้องมี title และ description`);
  }
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMdx)
    .parse(body);
  return {
    name,
    title,
    description,
    body,
    tree,
    minutes: minutesToRead(textOf(tree), language),
  };
}
