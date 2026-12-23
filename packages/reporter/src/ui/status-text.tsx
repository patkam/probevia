import { type HarResponse, outcomeOf } from "@probevia/schema";
import { useTranslation } from "react-i18next";

export function StatusText({ response }: { response: HarResponse }) {
  const { t } = useTranslation("report");
  const outcome = outcomeOf(response);
  const failed = outcome === "failed";
  return (
    <span className={failed ? "font-semibold text-failed" : ""}>
      {response.status > 0 ? response.status : t(`network.outcome.${outcome}`)}
    </span>
  );
}
