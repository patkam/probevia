export const sections = [
  {
    name: "qa",
    pages: [
      "quick-start",
      "record",
      "check",
      "data",
      "data-pool",
      "reuse",
      "results",
      "glossary",
      "troubleshooting",
    ],
  },
  {
    name: "dev",
    pages: [
      "cli",
      "yaml",
      "typescript",
      "mockvia",
      "mcp",
      "ci",
      "steps",
      "commands",
      "tools",
      "config",
    ],
  },
] as const;

export type SectionName = (typeof sections)[number]["name"];
export type PageName = (typeof sections)[number]["pages"][number];

export const pageNames: readonly PageName[] = sections.flatMap(
  ({ pages }) => pages,
);

export const qaPages: readonly PageName[] = sections[0].pages;

export const generatedPages: readonly PageName[] = [
  "steps",
  "commands",
  "tools",
  "config",
];

export function isPage(value: string): value is PageName {
  return pageNames.includes(value as PageName);
}

export function neighbours(page: PageName): {
  previous: PageName | undefined;
  next: PageName | undefined;
} {
  const index = pageNames.indexOf(page);
  return { previous: pageNames[index - 1], next: pageNames[index + 1] };
}
