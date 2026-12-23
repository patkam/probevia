import { textOf } from "@probevia/messages";
import type { Recording } from "@probevia/protocol";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../app/language.js";
import { Notice } from "../../components/ui/card.js";
import { StepText } from "../tests/step-text.js";

export function RecordingNotices({ recording }: { recording: Recording }) {
  const { t } = useTranslation("recorder");
  const language = useLanguage();
  const { problems, replayStopped } = recording;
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
        </Notice>
      )}
    </>
  );
}
