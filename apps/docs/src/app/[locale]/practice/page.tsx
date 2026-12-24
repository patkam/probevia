import type { Language } from "@probevia/ui";
import type { Metadata } from "next";
import { PracticeShop } from "../../../components/practice-shop";
import { messagesOf } from "../../../messages";

interface PageProps {
  params: Promise<{ locale: Language }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { practice } = messagesOf((await params).locale);
  return { title: practice.title, robots: { index: false } };
}

export default async function PracticePage({ params }: PageProps) {
  const { locale: language } = await params;
  const { practice } = messagesOf(language);
  return <PracticeShop language={language} notice={practice.notice} />;
}
