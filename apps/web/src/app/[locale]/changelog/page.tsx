import type { Language } from "@probevia/ui";
import { setRequestLocale } from "next-intl/server";
import { ChangelogPage } from "../../../components/changelog-page";
import { pageInfo } from "../../../page-info";
import { readReleases } from "../../../releases";

export const generateMetadata = pageInfo("changelog");

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  setRequestLocale((await params).locale as Language);
  return <ChangelogPage releases={await readReleases()} />;
}
