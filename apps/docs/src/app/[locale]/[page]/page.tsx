import type { Language } from "@probevia/ui";
import type { Metadata } from "next";
import { DocsPage } from "../../../components/docs-page";
import { renderPage } from "../../../components/mdx-body";
import { readPage } from "../../../content";
import { pageInfo } from "../../../page-info";
import { type PageName, pageNames } from "../../../pages";

interface PageProps {
  params: Promise<{ locale: Language; page: PageName }>;
}

export const generateStaticParams = () => pageNames.map((page) => ({ page }));

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale: language, page } = await params;
  const { title, description } = readPage(language, page);
  return pageInfo({ language, path: `/${page}`, title, description });
}

export default async function Page({ params }: PageProps) {
  const { locale: language, page } = await params;
  return (
    <DocsPage language={language} name={page}>
      {await renderPage(readPage(language, page), language)}
    </DocsPage>
  );
}
