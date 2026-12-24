import { textOf } from "@probevia/messages";
import type { Recording } from "@probevia/protocol";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../app/language.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { SecretDialog } from "../settings/secret-dialog.js";
import { StepText } from "../tests/step-text.js";

const recordedPassword = "QA_PASSWORD";

export function RecordingNotices({ recording }: { recording: Recording }) {
  const { t } = useTranslation(["recorder", "settings"]);
  const language = useLanguage();
  const { path, problems, replayStopped } = recording;
  const [asking, setAsking] = useState(false);
  return (
    <>
      {replayStopped && (
        <Notice tone="warning" title={t("replayStopped")}>
          <p>
            <StepText step={replayStopped.step} />
          </p>
          {replayStopped.message && (
            <p className="select-text">
              {textOf(replayStopped.message, language)}
            </p>
          )}
          <p>{t("replayStoppedHelp")}</p>
        </Notice>
      )}
      {problems.length > 0 && (
        <Notice tone="warning" title={t("problems")}>
          <ul className="list-disc pl-5">
            {problems.map((problem) => (
              <li key={problem}>{t(`problem.${problem}`)}</li>
            ))}
          </ul>
          {problems.includes("password") && (
            <Button
              size="small"
              className="self-start"
              onClick={() => setAsking(true)}
            >
              {t("settings:setSecret", { name: recordedPassword })}
            </Button>
          )}
          {asking && (
            <SecretDialog
              path={path}
              name={recordedPassword}
              onClose={() => setAsking(false)}
            />
          )}
        </Notice>
      )}
    </>
  );
}
