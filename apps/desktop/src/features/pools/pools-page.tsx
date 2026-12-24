import type { PoolSummary } from "@probevia/protocol";
import { CopyButton } from "@probevia/reporter/ui";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import {
  useCall,
  useProjectQuery,
  useProjectQueryOptions,
  useRefreshProject,
} from "../../app/engine.js";
import { FailureText, ProblemList, useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { classNames } from "../../components/ui/class-names.js";
import { SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { chosenEnvironment } from "../runs/environment.js";
import { runsLow, totalOf } from "./pool-counts.js";
import { type Imported, PoolImport } from "./pool-import.js";
import { PoolTable } from "./pool-table.js";

const lookAgainMs = 2000;
const sideBySide = 4;

function EnvironmentChoice({
  names,
  value,
  onChange,
}: {
  names: readonly string[];
  value: string;
  onChange(name: string): void;
}) {
  const { t } = useTranslation("pools");
  const label = t("environment");
  const options = names.map((name) => ({ value: name, label: name }));
  if (names.length > sideBySide) {
    return (
      <Select
        label={label}
        value={value}
        options={options}
        onChange={onChange}
      />
    );
  }
  return (
    <>
      <span aria-hidden className="text-muted text-xs">
        {label}
      </span>
      <Segmented
        label={label}
        value={value}
        options={options}
        onChange={onChange}
      />
    </>
  );
}

function PoolList({
  pools,
  chosen,
  onChoose,
  onNew,
}: {
  pools: readonly PoolSummary[];
  chosen: string | undefined;
  onChoose(name: string): void;
  onNew(): void;
}) {
  const { t } = useTranslation("pools");
  const textOf = (pool: PoolSummary) => {
    if (pool.problems.length > 0) return t("broken");
    if (pool.available === 0) return t("empty");
    return t("left", { free: pool.available, total: totalOf(pool) });
  };
  return (
    <Card className="w-[220px] shrink-0 overflow-hidden">
      <ul aria-label={t("list")}>
        {pools.map((pool) => (
          <li key={pool.name} className="border-hairline border-b">
            <button
              type="button"
              aria-current={pool.name === chosen ? "true" : undefined}
              onClick={() => onChoose(pool.name)}
              className={classNames(
                "flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left",
                pool.name === chosen ? "bg-accent-soft" : "hover:bg-canvas",
              )}
            >
              <span className="font-medium font-mono [overflow-wrap:anywhere]">
                {pool.name}
              </span>
              <span
                className={classNames(
                  "text-xs",
                  pool.problems.length > 0 || runsLow(pool)
                    ? "text-failed"
                    : "text-muted",
                )}
              >
                {textOf(pool)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button look="quiet" className="m-1" onClick={onNew}>
        {t("new")}
      </Button>
    </Card>
  );
}

function Reference({ name, columns }: PoolSummary) {
  const { t } = useTranslation("pools");
  const [chosen, setChosen] = useState<string>();
  const names = columns.map((column) => column.name);
  const column = names.find((item) => item === chosen) ?? names[0];
  if (column === undefined) return null;
  const reference = `\${pool.${name}.${column}}`;
  return (
    <div className="flex flex-wrap items-center gap-2 text-muted text-xs">
      <span>{t("useInStep")}</span>
      {names.length > 1 && (
        <Select
          label={t("column")}
          value={column}
          options={names.map((value) => ({ value, label: value }))}
          onChange={setChosen}
        />
      )}
      <code className="select-text rounded-[3px] border border-line bg-hairline px-1.5 py-0.5 font-mono text-ink">
        {reference}
      </code>
      <CopyButton
        label={t("copy")}
        name={t("copyColumn", { reference })}
        text={reference}
      />
    </div>
  );
}

function WarnAt({ path, pool }: { path: string; pool: PoolSummary }) {
  const { t } = useTranslation("pools");
  const id = useId();
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const save = (value: string) =>
    attempt(async () => {
      await call("pool.setWarnAt", {
        path,
        pool: pool.name,
        warnAt: Number(value),
      });
      await refresh(path);
    });
  return (
    <div className="flex items-center gap-2 text-soft text-xs">
      <label htmlFor={id}>{t("warnAt")}</label>
      <span className="flex w-16">
        <SavedInput
          id={id}
          type="number"
          min={0}
          value={String(pool.warnAt)}
          check={(value) =>
            /^\d{1,9}$/.test(value) ? undefined : "0–999999999"
          }
          onSave={save}
        />
      </span>
      <span>{t("rows")}</span>
    </div>
  );
}

function PoolDetails({
  path,
  environment,
  pool,
}: {
  path: string;
  environment: string | undefined;
  pool: PoolSummary;
}) {
  const { t } = useTranslation("pools");
  const optionsOf = useProjectQueryOptions();
  const place = environment === undefined ? { path } : { path, environment };
  const { data: rows } = useQuery({
    ...optionsOf("pool.rows", { ...place, pool: pool.name }),
    refetchInterval: lookAgainMs,
    enabled: pool.problems.length === 0,
  });
  if (pool.problems.length > 0) {
    return (
      <Notice tone="failed" title={t("broken")}>
        <ProblemList problems={pool.problems} />
      </Notice>
    );
  }
  return (
    <>
      <Reference {...pool} />
      {runsLow(pool) && (
        <Notice
          tone="failed"
          title={
            pool.available === 0
              ? t("isEmpty")
              : t("isLow", { count: pool.available })
          }
        />
      )}
      {rows && (
        <PoolTable
          path={path}
          environment={environment}
          pool={pool}
          rows={rows}
        />
      )}
      <WarnAt path={path} pool={pool} />
      <p className="text-muted text-xs">{t("help")}</p>
    </>
  );
}

interface PoolsPageProps {
  path: string;
  environment?: string | undefined;
  pool?: string;
  importing?: boolean;
}

export function PoolsPage(props: PoolsPageProps) {
  const { path } = props;
  const { t } = useTranslation("pools");
  const { saved } = useAppState();
  const { data: project } = useProjectQuery("project.summary", { path });
  const [asked, setAsked] = useState(props.environment);
  const [chosen, setChosen] = useState(props.pool);
  const [form, setForm] = useState<"rows" | "new" | undefined>(
    props.importing ? "rows" : undefined,
  );
  const [imported, setImported] = useState<Imported>();
  const names = project?.environments ?? [];
  const environment =
    names.find((name) => name === asked) ??
    chosenEnvironment(saved, project) ??
    names[0];
  const place = environment === undefined ? { path } : { path, environment };
  const optionsOf = useProjectQueryOptions();
  const { data: pools, error } = useQuery({
    ...optionsOf("pool.list", place),
    refetchInterval: lookAgainMs,
    enabled: project !== undefined,
  });
  const isNew = form === "new" || pools?.length === 0;
  const pool = isNew
    ? undefined
    : (pools?.find(({ name }) => name === chosen) ??
      pools?.find(runsLow) ??
      pools?.[0]);
  const choose = (name: string | undefined) => {
    setChosen(name);
    setForm(undefined);
    setImported(undefined);
  };
  const importForm = form && (
    <PoolImport
      key={`import:${environment}:${pool?.name}`}
      path={path}
      environment={environment}
      pool={pool}
      onDone={(result) => {
        choose(result.pool);
        setImported(result);
      }}
      onClose={() => setForm(undefined)}
    />
  );
  return (
    <>
      <PageHeader title={t("title")} above={path}>
        {environment !== undefined && (
          <EnvironmentChoice
            names={names}
            value={environment}
            onChange={(name) => {
              setAsked(name);
              choose(undefined);
            }}
          />
        )}
        <Button
          look="primary"
          disabled={!pools}
          onClick={() => {
            setForm(isNew ? "new" : "rows");
            setImported(undefined);
          }}
        >
          {t("importCsv")}
        </Button>
      </PageHeader>
      <p className="text-muted text-xs">{t("about")}</p>
      {error && <FailureText error={error} />}
      {imported && (
        <Notice
          tone="passed"
          title={t("added", { count: imported.added, pool: imported.pool })}
        >
          {imported.repeated > 0 && t("repeated", { count: imported.repeated })}
        </Notice>
      )}
      {pools?.length === 0 &&
        (importForm || (
          <EmptyCard
            title={t("none")}
            actions={<Button onClick={() => setForm("new")}>{t("new")}</Button>}
          >
            {t("help")}
          </EmptyCard>
        ))}
      {pools && pools.length > 0 && (
        <div className="flex items-start gap-3.5">
          <PoolList
            pools={pools}
            chosen={pool?.name}
            onChoose={choose}
            onNew={() => {
              choose(undefined);
              setForm("new");
            }}
          />
          <Card className="flex min-w-0 flex-1 flex-col gap-2.5 px-3.5 py-3">
            {pool ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-mono font-semibold text-sm">
                    {pool.name}
                  </h2>
                  <Chip tone="passed">
                    {t("available", { count: pool.available })}
                  </Chip>
                  <Chip tone="warning">
                    {t("reserved", { count: pool.reserved })}
                  </Chip>
                  <Chip>{t("used", { count: pool.used })}</Chip>
                </div>
                {importForm}
                <PoolDetails
                  key={`${environment}:${pool.name}`}
                  path={path}
                  environment={environment}
                  pool={pool}
                />
              </>
            ) : (
              <>
                <h2 className="font-semibold">{t("new")}</h2>
                {importForm}
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
