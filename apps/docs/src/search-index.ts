import type { Language } from "@probevia/ui";
import type { RootContent } from "mdast";
import { readPage } from "./content";
import { termsOf } from "./glossary";
import { type PageName, pageNames } from "./pages";
import { describeIn, readReference } from "./reference/read";
import { slug } from "./slug";
import { textOf } from "./text-of";

export interface SearchEntry {
  page: PageName;
  title: string;
  heading: string;
  anchor: string;
  text: string;
}

const squeeze = (text: string) => text.replace(/\s+/g, " ").trim();

function entriesOf(language: Language, name: PageName): SearchEntry[] {
  const { title, description, tree } = readPage(language, name);
  const first: SearchEntry = {
    page: name,
    title,
    heading: "",
    anchor: "",
    text: description,
  };
  const entries: SearchEntry[] = [first];
  const add = (node: RootContent) => {
    const last = entries.at(-1) ?? first;
    if (node.type === "heading") {
      const heading = squeeze(textOf(node));
      entries.push({
        page: name,
        title,
        heading,
        anchor: slug(heading),
        text: "",
      });
    } else {
      last.text = squeeze(`${last.text} ${textOf(node)}`);
    }
  };
  tree.children.forEach(add);
  return entries;
}

const nameOf = (field: { name: string } | { flags: string }) =>
  "flags" in field ? field.flags : field.name;

function generatedEntries(language: Language) {
  const { steps, commands, tools, config } = readReference();
  const say = (text: string) => describeIn(language, text);
  const list = [
    ...steps.map((item) => ({
      ...item,
      page: "steps" as const,
      name: item.kind,
    })),
    ...commands.map((item) => ({
      ...item,
      fields: item.options,
      page: "commands" as const,
    })),
    ...tools.map((item) => ({ ...item, page: "tools" as const })),
    ...config.map((item) => ({ ...item, fields: [], page: "config" as const })),
  ];
  return [
    ...list.map(({ page, name, description, fields }) => ({
      page,
      heading: name,
      anchor: slug(name),
      text: [
        say(description),
        ...fields.map((field) => `${nameOf(field)} ${say(field.description)}`),
      ].join(" "),
    })),
    ...termsOf(language).map(({ id, name, meaning }) => ({
      page: "glossary" as const,
      heading: name,
      anchor: id,
      text: meaning,
    })),
  ];
}

export function buildSearchIndex(language: Language): SearchEntry[] {
  const titles = new Map(
    pageNames.map((name) => [name, readPage(language, name).title]),
  );
  return [
    ...pageNames.flatMap((name) => entriesOf(language, name)),
    ...generatedEntries(language).map((entry) => ({
      ...entry,
      title: titles.get(entry.page) ?? "",
    })),
  ];
}
