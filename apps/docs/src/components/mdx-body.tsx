import { evaluate } from "@mdx-js/mdx";
import { CodeBlock, type Language } from "@probevia/ui";
import type { MDXComponents } from "mdx/types";
import { isValidElement, type ReactNode } from "react";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import type { Page } from "../content";
import { termsOf } from "../glossary";
import { messagesOf } from "../messages";
import { qaPages } from "../pages";
import { glossaryLinks } from "../remark/glossary-links";
import { headingIds } from "../remark/heading-ids";
import { pageLinks } from "../remark/page-links";
import { Example } from "./example";
import { ReferencePart } from "./reference-tables";
import { Screen } from "./screen";

const titles: Record<string, string> = {
  sh: "Terminal",
  powershell: "PowerShell",
  yaml: "YAML",
  ts: "TypeScript",
  json: "JSON",
  text: "",
};

function Glossary({ language }: { language: Language }) {
  return (
    <dl>
      {termsOf(language).map(({ id, name, meaning }) => (
        <div
          key={id}
          id={id}
          className="border-border border-t py-4 target:bg-accent"
        >
          <dt className="font-semibold">{name}</dt>
          <dd className="mt-1">{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

interface InLanguage {
  language: Language;
}

function Code({ language, children }: InLanguage & { children?: ReactNode }) {
  const { copy } = messagesOf(language);
  const props = isValidElement<{ className?: string; children?: string }>(
    children,
  )
    ? children.props
    : {};
  const name = props.className?.replace("language-", "") ?? "text";
  return (
    <CodeBlock
      code={(props.children ?? "").trimEnd()}
      title={titles[name] ?? name}
      copyLabel={copy.copy}
      copiedLabel={copy.copied}
      className="mt-4"
    />
  );
}

const Table = ({ children }: { children?: ReactNode }) => (
  <div className="mt-4 overflow-x-auto">
    <table>{children}</table>
  </div>
);

const Steps = ({ children }: { children: ReactNode }) => (
  <ol className="steps">{children}</ol>
);

interface StepProps extends InLanguage {
  screen: string;
  alt: string;
  children: ReactNode;
}

const Step = ({ language, screen, alt, children }: StepProps) => (
  <li>
    {children}
    <Screen language={language} name={screen} alt={alt} />
  </li>
);

const Note = ({ children }: { children: ReactNode }) => (
  <aside className="mt-4 rounded border border-border bg-muted px-4 py-3">
    {children}
  </aside>
);

function speaking<Props extends InLanguage>(
  Component: (props: Props) => ReactNode,
  language: Language,
) {
  return (props: Omit<Props, "language">) => (
    <Component {...({ ...props, language } as Props)} />
  );
}

const componentsFor = (language: Language): MDXComponents => ({
  pre: speaking(Code, language),
  table: Table,
  Steps,
  Step: speaking(Step, language),
  Note,
  Example: speaking(Example, language),
  Reference: speaking(ReferencePart, language),
  Glossary: speaking(Glossary, language),
});

export async function renderPage(page: Page, language: Language) {
  const linksTerms = qaPages.includes(page.name) && page.name !== "glossary";
  const { default: Body } = await evaluate(page.body, {
    ...runtime,
    remarkPlugins: [
      remarkGfm,
      headingIds,
      ...(linksTerms ? [[glossaryLinks, { language }] as const] : []),
      [pageLinks, { language }],
    ] as never,
  });
  return <Body components={componentsFor(language)} />;
}
