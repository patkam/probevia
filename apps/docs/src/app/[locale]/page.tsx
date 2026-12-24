import type { Language } from "@probevia/ui";
import type { Metadata } from "next";
import { Overview } from "../../components/overview";
import { messagesOf } from "../../messages";
import { pageInfo } from "../../page-info";

interface PageProps {
  params: Promise<{ locale: Language }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale: language } = await params;
  return pageInfo({ language, path: "", ...messagesOf(language).overview });
}

export default async function OverviewPage({ params }: PageProps) {
  return <Overview language={(await params).locale} />;
}
