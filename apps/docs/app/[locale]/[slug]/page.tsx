import { locales } from "@probevia/ui/lib/locale";
import { repoFileUrl } from "@probevia/ui/lib/site";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocsShell } from "../../../src/components/DocsShell";
import { DocLocale, mdxComponents } from "../../../src/components/mdx";
import { content } from "../../../src/content";
import { docPath } from "../../../src/links";
import {
  type DocId,
  docIds,
  docPage,
  isDocId,
  neighbours,
} from "../../../src/pages";
import { localeOf } from "../../../src/params";
import { contentFile } from "../../../src/source";
import { docsText } from "../../../src/text";

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return locales.flatMap((locale) => docIds.map((slug) => ({ locale, slug })));
}

async function slugOf({ params }: Props): Promise<DocId> {
  const { slug } = await params;
  if (!isDocId(slug)) notFound();
  return slug;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const locale = await localeOf(props);
  const page = docPage(await slugOf(props));
  return { title: page.title[locale], description: page.summary[locale] };
}

export default async function DocPage(props: Props) {
  const locale = await localeOf(props);
  const id = await slugOf(props);
  const page = docPage(id);
  const text = docsText[locale];
  const { previous, next } = neighbours(id);
  const { default: Content } = await content[locale][id]();
  return (
    <DocsShell locale={locale} current={id}>
      <article>
        <div className="crumb">
          <a href={docPath(locale)}>{text.title}</a> /{" "}
          {page.section === "qa" ? text.qa : text.dev}
        </div>
        <h1>{page.title[locale]}</h1>
        <p className="dlead">{page.summary[locale]}</p>
        <div className="meta">
          <span>{text.readTime(page.minutes)}</span>
          {page.drawn ? <span>{text.drawn}</span> : null}
        </div>
        <DocLocale locale={locale}>
          <Content components={mdxComponents} />
        </DocLocale>
        <a className="edit" href={repoFileUrl(contentFile(locale, id))}>
          {text.edit}
        </a>
        <div className="pn">
          {previous ? (
            <a href={docPath(locale, previous.id)}>
              <small>{text.previous}</small>
              {previous.title[locale]}
            </a>
          ) : (
            <span />
          )}
          {next ? (
            <a href={docPath(locale, next.id)}>
              <small>{text.next}</small>
              {next.title[locale]}
            </a>
          ) : null}
        </div>
      </article>
    </DocsShell>
  );
}
