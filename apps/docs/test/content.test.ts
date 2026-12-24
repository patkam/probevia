import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type Language, languages } from "@probevia/ui";
import type { Nodes, Root } from "mdast";
import type { MdxJsxFlowElement } from "mdast-util-mdx-jsx";
import { buildProgram, type CliContext } from "probevia";
import { visit } from "unist-util-visit";
import { expect, it } from "vitest";
import { readExample, readPage } from "../src/content";
import { termsOf } from "../src/glossary";
import { type PageName, pageNames, qaPages } from "../src/pages";
import { readPicture } from "../src/picture-size";
import { describeIn, readReference } from "../src/reference/read";
import { hrefOf } from "../src/remark/page-links";

const pages = languages.flatMap((language) =>
  pageNames.map((name) => [language, name] as const),
);
const qa = languages.flatMap((language) =>
  qaPages.map((name) => [language, name] as const),
);

function collect<T>(tree: Root, pick: (node: Nodes) => T | undefined): T[] {
  const found: T[] = [];
  visit(tree, (node) => {
    const value = pick(node as Nodes);
    if (value !== undefined) found.push(value);
  });
  return found;
}

const isElement = (node: Nodes): node is MdxJsxFlowElement =>
  node.type === "mdxJsxFlowElement";

const elementsOf = (tree: Root, name: string) =>
  collect(tree, (node) =>
    isElement(node) && node.name === name ? node : undefined,
  );

const attribute = (element: MdxJsxFlowElement, name: string) => {
  const found = element.attributes.find(
    (item) => item.type === "mdxJsxAttribute" && item.name === name,
  );
  return typeof found?.value === "string" ? found.value : undefined;
};

it.each(languages)(
  "has a file for each page in %s, and no other",
  (language) => {
    const files = readdirSync(join(process.cwd(), "content/docs", language));
    expect(files.sort()).toEqual(pageNames.map((name) => `${name}.mdx`).sort());
  },
);

function shapeOf(language: Language, name: PageName) {
  return readPage(language, name).tree.children.map((node) => {
    if (node.type === "heading") return `h${node.depth}`;
    if (node.type === "list") return `list ${node.children.length}`;
    if (node.type === "table") return `table ${node.children.length}`;
    if (!isElement(node)) return node.type;
    const steps = node.children
      .filter(isElement)
      .map((step) => attribute(step, "screen"));
    return `${node.name} ${steps.join(" ")}`;
  });
}

it.each(pageNames)("tells the same story in both languages: %s", (name) => {
  expect(shapeOf("en", name)).toEqual(shapeOf("th", name));
});

it.each(qa)("shows a picture in every step of %s/%s", (language, name) => {
  for (const step of elementsOf(readPage(language, name).tree, "Step")) {
    const screen = attribute(step, "screen");
    expect(attribute(step, "alt")).toBeTruthy();
    const { width, height } = readPicture(
      `/screens/${language}/${screen}.webp`,
    );
    expect(width).toBeGreaterThan(600);
    expect(height).toBeGreaterThan(200);
  }
});

it.each(qa)("needs no code or terminal in %s/%s", (language, name) => {
  const { tree, body } = readPage(language, name);
  expect(
    collect(tree, (node) => (node.type === "code" ? node : undefined)),
  ).toEqual([]);
  expect(elementsOf(tree, "Example")).toEqual([]);
  expect(body).not.toMatch(/\b(yaml|terminal|powershell|npm|probevia run)\b/i);
});

it.each(pages)(
  "links only to pages and terms that exist in %s/%s",
  (language, name) => {
    const terms = termsOf(language).map(({ id }) => id);
    const { tree } = readPage(language, name);
    const links = collect(tree, (node) =>
      node.type === "link" ? node.url : undefined,
    );
    for (const link of links) {
      expect(hrefOf(link, language)).toBeTruthy();
      const [, term] = /^glossary#(.+)$/.exec(link) ?? [];
      if (term) expect(terms).toContain(term);
      if (link.startsWith("web:")) expect(["web:download"]).toContain(link);
    }
  },
);

it.each(pages)(
  "shows only example files that exist in %s/%s",
  (language, name) => {
    for (const example of elementsOf(
      readPage(language, name).tree,
      "Example",
    )) {
      const file =
        attribute(example, "from") ??
        `guide/${language}/${attribute(example, "file")}`;
      expect(readExample(file)).not.toBe("");
    }
  },
);

it("has no picture that is missing in one language", () => {
  const [thai, english] = languages.map((language) =>
    readdirSync(join(process.cwd(), "public/screens", language)).sort(),
  );
  expect(english).toEqual(thai);
});

function checkCommand(line: string) {
  let command = buildProgram({} as CliContext, () => {});
  const words = (line.match(/"[^"]*"|\S+/g) ?? []).slice(1);
  while (command.commands.some((child) => child.name() === words[0])) {
    const name = words.shift();
    command =
      command.commands.find((child) => child.name() === name) ?? command;
  }
  const known = [...command.options.map(({ long }) => long), "--help"];
  if (command.name() === "probevia") known.push("--version");
  for (const word of words.filter((item) => item.startsWith("--"))) {
    expect(known, line).toContain(word);
  }
  if (command.name() === "probevia") {
    expect(words.filter((item) => !item.startsWith("--"))).toEqual([]);
  }
}

it.each(pages)("uses only commands of the CLI in %s/%s", (language, name) => {
  const { tree } = readPage(language, name);
  const lines = collect(tree, (node) => {
    if (node.type === "code" && node.lang === "sh") return node.value;
    if (node.type === "inlineCode" && node.value.startsWith("probevia ")) {
      return node.value;
    }
    return undefined;
  }).flatMap((text) => text.split("\n"));
  for (const line of lines) {
    const start = line.search(/\bprobevia (?!--( |$))/);
    if (/^(probevia |claude mcp add )/.test(line) && start >= 0) {
      checkCommand(line.slice(line.lastIndexOf(" probevia ") + 1).trim());
    }
  }
});

it("describes every generated item in English and gives each step an example", () => {
  const reference = readReference();
  expect(reference.steps.length).toBeGreaterThan(10);
  for (const { kind, description } of reference.steps) {
    expect(describeIn("th", description)).toMatch(/\p{Script=Thai}/u);
    expect(describeIn("en", description)).not.toMatch(/\p{Script=Thai}/u);
    for (const language of languages) {
      const file = `../../examples/guide/${language}/tests/steps/${kind}.probe.yaml`;
      expect(existsSync(join(process.cwd(), file)), file).toBe(true);
    }
  }
});

it("explains the same terms in both languages", () => {
  const [thai, english] = languages.map((language) =>
    termsOf(language).map(({ id }) => id),
  );
  expect(english).toEqual(thai);
});
