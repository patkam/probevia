import { harFileName } from "@probevia/core/file-names";
import type { RunResults } from "@probevia/protocol";
import {
  type ReportSource,
  ReportSourceContext,
  toRelativeUrl,
} from "@probevia/reporter/ui";
import { stepSchema, type TestReport } from "@probevia/schema";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useEngine } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { Dialog } from "../../components/ui/dialog.js";
import { StepText } from "../tests/step-text.js";
import {
  AllMediaButton,
  MediaButton,
  ShownRunContext,
} from "./media-buttons.js";

function pathInFolder(folder: string, path: string): string {
  const separator = folder.includes("\\") ? "\\" : "/";
  return [folder, ...path.split("/")].join(separator);
}

export type SaveHar = (test: TestReport) => void;

export function useSaveHar(path: string, runId: string) {
  const call = useCall();
  const attempt = useAttempt();
  const platform = usePlatform();
  const [savedTo, setSavedTo] = useState<string>();
  const save: SaveHar = (test) =>
    void attempt(async () => {
      const har = test.network?.har;
      if (har === undefined) return;
      const to = await platform.pickSaveFile(harFileName(test));
      if (to === undefined) return;
      setSavedTo(undefined);
      await call("run.saveHar", { path, runId, har, to });
      setSavedTo(to);
    });
  return { save, savedTo };
}

export function ReportSourceProvider({
  path,
  run,
  saveHar,
  children,
}: {
  path: string;
  run: RunResults;
  saveHar: SaveHar;
  children: ReactNode;
}) {
  const { t } = useTranslation("results");
  const { status } = useEngine();
  const attempt = useAttempt();
  const platform = usePlatform();
  const [picture, setPicture] = useState<string>();
  const { folder, files } = run;
  const port = status.phase === "ready" ? status.port : undefined;
  const links = useMemo(() => {
    const urlOf = (file: string) =>
      `http://127.0.0.1:${port}${files}${toRelativeUrl(file)}`;
    const loadHar: ReportSource["loadHar"] = async ({ har }) => {
      try {
        const response = await fetch(urlOf(har));
        return response.ok ? await response.json() : undefined;
      } catch {
        return undefined;
      }
    };
    return { urlOf, loadHar };
  }, [port, files]);
  const shownRun = useMemo(
    () => ({ path, runId: run.results.id }),
    [path, run.results.id],
  );
  const source: ReportSource = {
    ...links,
    openFile: (file) => {
      if (file.endsWith(".png")) setPicture(file);
      else {
        void attempt(() => platform.showInFolder(pathInFolder(folder, file)));
      }
    },
    saveHar: (_har, test) => saveHar(test),
    stepText: ({ step, description }) => {
      const known = stepSchema.safeParse(step);
      return known.success ? <StepText step={known.data} /> : description;
    },
    DownloadButton: MediaButton,
    mediaActions: (test) => <AllMediaButton test={test} />,
  };
  return (
    <ReportSourceContext value={source}>
      <ShownRunContext value={shownRun}>{children}</ShownRunContext>
      {picture !== undefined && (
        <Dialog
          title={t("picture")}
          size="picture"
          onClose={() => setPicture(undefined)}
        >
          <img src={links.urlOf(picture)} alt={t("picture")} />
        </Dialog>
      )}
    </ReportSourceContext>
  );
}
