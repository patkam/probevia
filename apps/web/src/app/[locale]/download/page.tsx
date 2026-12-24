import type { Language } from "@probevia/ui";
import { setRequestLocale } from "next-intl/server";
import { DownloadPage } from "../../../components/download-page";
import { pageInfo } from "../../../page-info";
import { readReleases } from "../../../releases";

export const generateMetadata = pageInfo("download");

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  setRequestLocale((await params).locale as Language);
  const [release] = await readReleases();
  return <DownloadPage release={release} />;
}
