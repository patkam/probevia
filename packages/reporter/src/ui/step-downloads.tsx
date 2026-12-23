import type { DownloadReport } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { formatSize, toRelativeUrl } from "./format.js";

export function StepDownloads({
  downloads = [],
}: {
  downloads: DownloadReport[] | undefined;
}) {
  const { t } = useTranslation();
  if (downloads.length === 0) return null;
  return (
    <section className="rounded border border-line bg-white px-4 py-3 text-[13px]">
      <h3 className="font-semibold">{t("downloads")}</h3>
      <ul className="mt-1 flex flex-col gap-1">
        {downloads.map(({ name, path, size }) => (
          <li key={path} className="wrap-anywhere">
            <a href={toRelativeUrl(path)} className="underline">
              {name}
            </a>{" "}
            <span className="text-xs text-muted">{formatSize(size)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
