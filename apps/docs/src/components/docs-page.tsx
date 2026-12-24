import type { Language } from "@probevia/ui";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { editLink } from "../addresses";
import { readPage } from "../content";
import { messagesOf } from "../messages";
import { generatedPages, neighbours, type PageName } from "../pages";
import { DocsFrame } from "./docs-frame";

interface DocsPageProps {
  language: Language;
  name: PageName;
  children: ReactNode;
}

export function DocsPage({ language, name, children }: DocsPageProps) {
  const { page: text, nav } = messagesOf(language);
  const { title, description, minutes } = readPage(language, name);
  const { previous, next } = neighbours(name);
  const linkTo = (page: PageName | undefined) => ({
    href: page ? `/${language}/${page}` : `/${language}`,
    label: page ? readPage(language, page).title : nav.overview,
  });
  const before = linkTo(previous);
  const after = linkTo(next);
  return (
    <DocsFrame language={language} path={`/${language}/${name}`}>
      <article className="docs">
        <h1>{title}</h1>
        <p className="mt-2 text-[17px] text-muted-foreground">{description}</p>
        {generatedPages.includes(name) ? null : (
          <p className="mt-2 text-muted-foreground text-sm">
            {text.minutes.replace("{count}", String(minutes))}
          </p>
        )}
        {children}
      </article>
      <p className="mt-12 text-sm">
        <a
          href={editLink(language, name)}
          className="text-muted-foreground underline underline-offset-3 hover:text-foreground"
        >
          {text.edit}
        </a>
      </p>
      <nav
        aria-label={text.neighbours}
        className="mt-5 grid gap-3 border-border border-t pt-5 sm:grid-cols-2"
      >
        <a
          href={before.href}
          rel="prev"
          className="rounded border border-border px-4 py-3 no-underline hover:bg-muted"
        >
          <span className="flex items-center gap-1.5 text-muted-foreground text-sm">
            <ArrowLeft size={15} aria-hidden="true" />
            {text.previous}
          </span>
          <span className="font-medium text-foreground">{before.label}</span>
        </a>
        <a
          href={after.href}
          rel="next"
          className="rounded border border-border px-4 py-3 text-right no-underline hover:bg-muted"
        >
          <span className="flex items-center justify-end gap-1.5 text-muted-foreground text-sm">
            {text.next}
            <ArrowRight size={15} aria-hidden="true" />
          </span>
          <span className="font-medium text-foreground">{after.label}</span>
        </a>
      </nav>
    </DocsFrame>
  );
}
