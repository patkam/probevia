import type { CommandOutput } from "@probevia/schema";
import { useTranslation } from "react-i18next";

const streams = ["stdout", "stderr"] as const;

export function StepOutput({ output }: { output: CommandOutput }) {
  const { t } = useTranslation("report");
  const { exitCode } = output;
  const printed = streams.filter((name) => output[name].trim() !== "");
  return (
    <section className="rounded border border-line bg-surface px-4 py-3 text-[13px]">
      <h3 className="font-semibold">
        {t("output")}{" "}
        <span className="text-xs font-normal text-muted">
          {exitCode === undefined
            ? t("stopped")
            : t("exitCode", { code: exitCode })}
        </span>
      </h3>
      {printed.length === 0 && (
        <p className="mt-1 text-xs text-muted">{t("noOutput")}</p>
      )}
      {printed.map((name) => (
        <div key={name} className="mt-2">
          <p className="text-xs text-muted">{name}</p>
          <pre className="mt-0.5 max-h-80 overflow-auto rounded bg-canvas px-2 py-1.5 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
            {output[name].trimEnd()}
          </pre>
        </div>
      ))}
    </section>
  );
}
