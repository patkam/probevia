import type { BrowserDownload, BrowserState } from "@probevia/protocol";
import {
  type DownloadableBrowser,
  downloadableBrowserSchema,
} from "@probevia/schema";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useBrowsers, useDownloadBrowser } from "../../app/browsers.js";
import { useCall, useEngine } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { FieldProblem } from "../../components/ui/input.js";

export function DownloadProgress({
  name,
  progress: { file, percent, megabytes },
}: {
  name: string;
  progress: BrowserDownload;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex w-full flex-col gap-1">
      <progress
        aria-label={t("downloading", { browser: name })}
        value={percent}
        max={100}
        className="h-1.5 w-full accent-accent"
      />
      <span className="text-muted text-xs">
        {megabytes === 0
          ? t("downloadStarting")
          : t("downloadProgress", { file, percent, megabytes })}
      </span>
    </div>
  );
}

function BrowserRow({
  state: { browser, installed, downloading },
  failed,
}: {
  state: BrowserState;
  failed: boolean;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const download = useDownloadBrowser();
  const name = t(`common:browser.${browser}`);
  const { data: downloadable } = downloadableBrowserSchema.safeParse(browser);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div className="min-w-0 flex-1">
        <span>{name}</span>
        {browser === "webkit" && (
          <p className="text-muted text-xs">{t("webkitHelp")}</p>
        )}
      </div>
      {installed && <Chip tone="passed">{t("installed")}</Chip>}
      {!installed && !downloadable && <Chip>{t("notFound")}</Chip>}
      {!installed && downloadable && !downloading && (
        <Button
          size="small"
          aria-label={t("downloadBrowser", { browser: name })}
          onClick={() => void attempt(() => download(downloadable))}
        >
          {t("download")}
        </Button>
      )}
      {downloadable && downloading && (
        <>
          <Button
            size="small"
            aria-label={t("cancelDownload", { browser: name })}
            onClick={() =>
              void attempt(() =>
                call("browser.cancel", { browser: downloadable }),
              )
            }
          >
            {t("common:cancel")}
          </Button>
          <DownloadProgress name={name} progress={downloading} />
        </>
      )}
      {failed && !downloading && !installed && (
        <div className="w-full">
          <FieldProblem>{t("downloadFailed")}</FieldProblem>
        </div>
      )}
    </li>
  );
}

export function BrowsersCard() {
  const { t } = useTranslation("settings");
  const { onEvent } = useEngine();
  const browsers = useBrowsers();
  const [failed, setFailed] = useState<DownloadableBrowser>();
  useEffect(
    () =>
      onEvent((event) => {
        if (event.type !== "browserInstalled") return;
        setFailed(event.ok || event.cancelled ? undefined : event.browser);
      }),
    [onEvent],
  );
  return (
    <Card className="flex flex-col gap-2.5 p-3.5">
      <h2 className="font-semibold">{t("browsers")}</h2>
      <p className="text-muted text-xs">{t("browsersHelp")}</p>
      <ul aria-label={t("browsers")} className="flex flex-col gap-2">
        {browsers.map((state) => (
          <BrowserRow
            key={state.browser}
            state={state}
            failed={failed === state.browser}
          />
        ))}
      </ul>
    </Card>
  );
}
