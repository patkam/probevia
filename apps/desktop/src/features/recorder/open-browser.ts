import type { ParamsOf } from "@probevia/protocol";
import { elementKinds } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { type RecordingPurpose, useRecording } from "../../app/recording.js";
import { chosenEnvironment } from "../runs/environment.js";
import { useWithBrowser } from "../runs/start-run.js";

type OpenParams = Omit<
  ParamsOf<"record.start">,
  "path" | "environment" | "labels" | "record"
>;

export function useElementLabels(): ParamsOf<"record.start">["labels"] {
  const { t } = useTranslation("inspector");
  return Object.fromEntries(
    elementKinds.map((kind) => [kind, t(`kind.${kind}`)]),
  ) as ParamsOf<"record.start">["labels"];
}

export function useOpenBrowser(path: string) {
  const { saved } = useAppState();
  const call = useCall();
  const attempt = useAttempt();
  const withBrowser = useWithBrowser();
  const { start } = useRecording();
  const { data: project } = useProjectQuery("project.summary", { path });
  const environment = chosenEnvironment(saved, project);
  const labels = useElementLabels();

  return (name: string, params: OpenParams, purpose: RecordingPurpose) =>
    attempt(() =>
      withBrowser(path, async () => {
        const isPointing = purpose.for === "point";
        await start(
          name,
          {
            ...params,
            path,
            labels,
            record: !isPointing,
            ...(environment === undefined ? {} : { environment }),
          },
          purpose,
        );
        if (isPointing) await call("record.status", { status: "picking" });
      }),
    );
}
