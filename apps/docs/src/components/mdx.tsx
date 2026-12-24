"use client";

import { AppFigure, type FigureKind } from "@probevia/ui/AppFigure";
import { CodeBlock } from "@probevia/ui/CodeBlock";
import type { Locale } from "@probevia/ui/lib/locale";
import type { MDXComponents } from "mdx/types";
import {
  createContext,
  isValidElement,
  type ReactNode,
  useContext,
} from "react";
import { webPath } from "../links";
import { docsText } from "../text";

const LocaleContext = createContext<Locale>("th");

export function DocLocale({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>
  );
}

export function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return textOf(node.props.children);
  }
  return "";
}

export function Pre({ children }: { children?: ReactNode }) {
  const locale = useContext(LocaleContext);
  return (
    <CodeBlock code={textOf(children).replace(/\n$/, "")} locale={locale}>
      {children}
    </CodeBlock>
  );
}

export function Table({ children }: { children?: ReactNode }) {
  return (
    <div className="scroll">
      <table>{children}</table>
    </div>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="do">{children}</ol>;
}

export function Figure({ kind }: { kind: FigureKind }) {
  return <AppFigure kind={kind} locale={useContext(LocaleContext)} />;
}

export function Step({
  title,
  fig,
  children,
}: {
  title: string;
  fig?: FigureKind;
  children: ReactNode;
}) {
  return (
    <li>
      <b className="t">{title}</b>
      <p>{children}</p>
      {fig ? <Figure kind={fig} /> : null}
    </li>
  );
}

export function Tip({ children }: { children: ReactNode }) {
  const text = docsText[useContext(LocaleContext)];
  return (
    <div className="tip">
      <b>{text.tip}:</b> {children}
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="warn">{children}</div>;
}

export function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="faq">
      <summary>{q}</summary>
      <p>{children}</p>
    </details>
  );
}

export function Terms({ children }: { children: ReactNode }) {
  return <dl className="gl">{children}</dl>;
}

export function Term({
  id,
  name,
  children,
}: {
  id: string;
  name: string;
  children: ReactNode;
}) {
  return (
    <>
      <dt id={id}>{name}</dt>
      <dd>{children}</dd>
    </>
  );
}

export function WebLink({
  page,
  children,
}: {
  page: "download" | "changelog";
  children: ReactNode;
}) {
  return <a href={webPath(useContext(LocaleContext), page)}>{children}</a>;
}

export const mdxComponents: MDXComponents = {
  pre: Pre,
  table: Table,
  Steps,
  Step,
  Figure,
  Tip,
  Note,
  Faq,
  Terms,
  Term,
  WebLink,
};
