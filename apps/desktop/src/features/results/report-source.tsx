import type { RunResults } from "@probevia/protocol";
import {
  harFileName,
  type ReportSource,
  ReportSourceContext,
  toRelativeUrl,
} from "@probevia/reporter/ui";
import { stepSchema } from "@probevia/schema";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useEngine } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { Dialog } from "../../components/ui/dialog.js";
import { StepText } from "../tests/step-text.js";

function pathInFolder(folder: string, path: string): string {
  const separator = folder.includes("\\") ? "\\" : "/";
  return [folder, ...path.split("/")].join(separator);
}

export function useSaveHar(path: string, runId: string) {
  const call = useCall();
  const attempt = useAttempt();
  const platform = usePlatform();
  return (har: string, fileName: string) =>
    void attempt(async () => {
      const to = await platform.pickSaveFile(fileName);
      if (to !== undefined) await call("run.saveHar", { path, runId, har, to });
    });
}

export function ReportSourceProvider({
  path,
  run,
  children,
}: {
  path: string;
  run: RunResults;
  children: ReactNode;
}) {
  const { t } = useTranslation("results");
  const { status } = useEngine();
  const attempt = useAttempt();
  const platform = usePlatform();
  const [picture, setPicture] = useState<string>();
  const { folder, files, results } = run;
  const save = useSaveHar(path, results.id);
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
  const source: ReportSource = {
    ...links,
    openFile: (file) => {
      if (file.endsWith(".png")) setPicture(file);
      else {
        void attempt(() => platform.showInFolder(pathInFolder(folder, file)));
      }
    },
    saveHar: (_har, test) => {
      if (test.network) save(test.network.har, harFileName(test));
    },
    stepText: ({ step, description }) => {
      const known = stepSchema.safeParse(step);
      return known.success ? <StepText step={known.data} /> : description;
    },
  };
  return (
    <ReportSourceContext value={source}>
      {children}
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
