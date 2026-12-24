import type { Language } from "@probevia/ui";
import { setRequestLocale } from "next-intl/server";
import { HomePage } from "../../components/home-page";
import { pageInfo } from "../../page-info";

export const generateMetadata = pageInfo("home");

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  setRequestLocale((await params).locale as Language);
  return <HomePage />;
}
