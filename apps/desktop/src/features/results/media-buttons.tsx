import { mediaZipName } from "@probevia/core/file-names";
import type { ParamsOf } from "@probevia/protocol";
import type { DownloadButtonProps } from "@probevia/reporter/ui";
import type { TestReport } from "@probevia/schema";
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { shownTest } from "../../app/navigation.js";
import { ExportButton } from "./export-button.js";

export const ShownRunContext = createContext({ path: "", runId: "" });

function useSaveMedia() {
  const run = useContext(ShownRunContext);
  const call = useCall();
  return (test: TestReport, media: ParamsOf<"media.export">["media"]) =>
    (to: string) =>
      call("media.export", {
        ...run,
        test: shownTest(test),
        media,
        to,
      });
}

export function MediaButton({ test, media, name, label }: DownloadButtonProps) {
  const save = useSaveMedia();
  return (
    <ExportButton
      size="small"
      name={name}
      label={label}
      onSave={save(test, media)}
    />
  );
}

export function AllMediaButton({ test }: { test: TestReport }) {
  const { t } = useTranslation("results");
  const save = useSaveMedia();
  if (test.steps.every(({ screenshots }) => screenshots.length === 0)) {
    return null;
  }
  return (
    <ExportButton
      size="small"
      name={mediaZipName(test)}
      label={t(test.video ? "saveMedia" : "savePictures")}
      onSave={save(test, { kind: "all" })}
    />
  );
}
