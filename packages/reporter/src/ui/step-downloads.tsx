import type { DownloadReport } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { formatSize } from "./format.js";
import { FileLink } from "./report-files.js";

export function StepDownloads({
  downloads = [],
}: {
  downloads: DownloadReport[] | undefined;
}) {
  const { t } = useTranslation("report");
  if (downloads.length === 0) return null;
  return (
    <section className="rounded border border-line bg-surface px-4 py-3 text-[13px]">
      <h3 className="font-semibold">{t("downloads")}</h3>
      <ul className="mt-1 flex flex-col gap-1">
        {downloads.map(({ name, path, size }) => (
          <li key={path} className="wrap-anywhere">
            <FileLink path={path} className="underline">
              {name}
            </FileLink>{" "}
            <span className="text-xs text-muted">{formatSize(size)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
