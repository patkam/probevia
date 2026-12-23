import { textOf } from "@probevia/messages";
import type { FailingTest, ProjectOverview } from "@probevia/protocol";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCurrentRun } from "../../app/current-run.js";
import { useProjectQuery, useProjectQueryOptions } from "../../app/engine.js";
import { useLanguage } from "../../app/language.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { runsLow, totalOf } from "../pools/pool-counts.js";
import { chosenEnvironment } from "../runs/environment.js";
import { useStartRun } from "../runs/start-run.js";

const tones = {
  failing: "failed",
  pool: "failed",
  flaky: "warning",
  neverRun: "neutral",
} as const;

function Item({
  kind,
  name,
  why,
  action,
  disabled,
  onAct,
}: {
  kind: keyof typeof tones;
  name: string;
  why: ReactNode;
  action: string;
  disabled?: boolean;
  onAct(): void;
}) {
  const { t } = useTranslation("dashboard");
  return (
    <li className="flex items-center gap-2.5 border-hairline border-b px-3.5 py-2">
      <span className="min-w-14">
        <Chip tone={tones[kind]}>{t(`kind.${kind}`)}</Chip>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="[overflow-wrap:anywhere]">{name}</span>
        <span className="line-clamp-2 text-muted text-xs [overflow-wrap:anywhere]">
          {why}
        </span>
      </span>
      <Button
        size="small"
        disabled={disabled}
        aria-label={t("named", { action, name })}
        onClick={onAct}
      >
        {action}
      </Button>
    </li>
  );
}

function useFailure(): (test: FailingTest) => string {
  const { t } = useTranslation("dashboard");
  const language = useLanguage();
  return ({ step, error }) => {
    const place =
      step === undefined ? t("failedLast") : t("failedAt", { step });
    if (!error) return place;
    return t("failedWhy", {
      place,
      error: textOf(error, language).split("\n")[0],
    });
  };
}

function useLowPools(path: string) {
  const { saved } = useAppState();
  const { data: project } = useProjectQuery("project.summary", { path });
  const environment =
    chosenEnvironment(saved, project) ?? project?.environments[0];
  const { data = [] } = useQuery({
    ...useProjectQueryOptions()(
      "pool.list",
      environment === undefined ? { path } : { path, environment },
    ),
    enabled: project !== undefined,
  });
  return { environment, low: data.filter(runsLow) };
}

export function LookFirst({
  path,
  overview,
}: {
  path: string;
  overview: ProjectOverview;
}) {
  const { t } = useTranslation(["dashboard", "pools"]);
  const { go } = useNavigation();
  const start = useStartRun();
  const current = useCurrentRun();
  const failureOf = useFailure();
  const { data } = useProjectQuery("tests.list", { path });
  const pools = useLowPools(path);
  const { failing, neverRun } = overview;
  const keyOf = ({ file, name }: { file: string; name: string }) =>
    `${file}:${name}`;
  const failingKeys = new Set(failing.map(keyOf));
  const flaky = overview.flaky.filter((test) => !failingKeys.has(keyOf(test)));
  const run = (file: string) => {
    const tests = data?.tests.filter((test) => test.file === file) ?? [];
    return start({ path, tests, files: [file] });
  };
  return (
    <Card className="flex min-w-0 flex-1 flex-col">
      <h2 className="border-line border-b px-3.5 py-2.5 font-semibold">
        {t("look")}
      </h2>
      <ul aria-label={t("look")} className="max-h-64 overflow-y-auto">
        {failing.map((test) => {
          const { file, name, browser, row, runId } = test;
          const shown = {
            file,
            name,
            browser,
            ...(row === undefined ? {} : { row }),
          };
          return (
            <Item
              key={keyOf(test)}
              kind="failing"
              name={name}
              why={failureOf(test)}
              action={t("seeResult")}
              onAct={() => go({ name: "result", runId, test: shown })}
            />
          );
        })}
        {pools.low.map((pool) => (
          <Item
            key={`pool:${pool.name}`}
            kind="pool"
            name={t("poolName", { pool: pool.name })}
            why={
              pool.available === 0
                ? t("poolEmpty")
                : t("poolLeft", { free: pool.available, total: totalOf(pool) })
            }
            action={t("pools:addData")}
            onAct={() =>
              go({
                name: "pools",
                environment: pools.environment,
                pool: pool.name,
                importing: true,
              })
            }
          />
        ))}
        {flaky.map((test) => (
          <Item
            key={keyOf(test)}
            kind="flaky"
            name={test.name}
            why={t("flakyWhy", {
              passed: test.runs - test.failures,
              runs: test.runs,
            })}
            action={t("editSteps")}
            onAct={() => go({ name: "test", file: test.file })}
          />
        ))}
        {neverRun.map((test) => (
          <Item
            key={keyOf(test)}
            kind="neverRun"
            name={test.name}
            why={t("neverRunWhy")}
            action={t("run")}
            disabled={!data || current?.status === "running"}
            onAct={() => run(test.file)}
          />
        ))}
      </ul>
      {failing.length + pools.low.length + flaky.length + neverRun.length ===
        0 && <p className="px-3.5 py-3 text-muted">{t("nothing")}</p>}
    </Card>
  );
}
