import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { useCall, useEngine } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { Input } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Select } from "../../components/ui/select.js";
import { startOfDay } from "./days.js";
import { DeleteRunsDialog } from "./delete-runs.js";
import { RunTable } from "./run-table.js";

const runsAtOnce = 50;
const results = ["all", "passed", "failed", "stopped"] as const;

interface Filters {
  result: (typeof results)[number];
  environment: string;
  from: string;
  to: string;
}

const noFilters: Filters = { result: "all", environment: "", from: "", to: "" };

function useRuns(path: string, { result, environment, from, to }: Filters) {
  const call = useCall();
  const { status } = useEngine();
  const start = startOfDay(from);
  const end = startOfDay(to, 1);
  const params = {
    path,
    limit: runsAtOnce,
    ...(result === "all" ? {} : { status: result }),
    ...(environment === "" ? {} : { environment }),
    ...(start === undefined ? {} : { from: start }),
    ...(end === undefined ? {} : { to: end }),
  };
  return useInfiniteQuery({
    queryKey: [path, "project.runs", "pages", params],
    queryFn: ({ pageParam: offset }) =>
      call("project.runs", { ...params, offset }),
    initialPageParam: 0,
    getNextPageParam: ({ total }, pages) => {
      const next = pages.length * runsAtOnce;
      return next < total ? next : undefined;
    },
    placeholderData: keepPreviousData,
    enabled: status.phase === "ready",
  });
}

function MoreRuns({ onMore }: { onMore(): void }) {
  const { t } = useTranslation("runs");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && onMore(),
      { rootMargin: "600px" },
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [onMore]);
  return (
    <div ref={box} className="flex justify-center">
      <Button look="quiet" onClick={onMore}>
        {t("more")}
      </Button>
    </div>
  );
}

function DateField({
  label,
  onChange,
  ...limits
}: {
  label: string;
  value: string;
  min?: string | undefined;
  max?: string | undefined;
  onChange(day: string): void;
}) {
  const id = useId();
  return (
    <span className="ml-1.5 flex items-center gap-1.5">
      <label htmlFor={id} className="text-muted text-xs">
        {label}
      </label>
      <Input
        id={id}
        type="date"
        onChange={({ target }) => onChange(target.value)}
        {...limits}
      />
    </span>
  );
}

function FilterBar({
  filters,
  environments,
  onChange,
}: {
  filters: Filters;
  environments: readonly string[];
  onChange(filters: Filters): void;
}) {
  const { t } = useTranslation("runs");
  const { result, environment, from, to } = filters;
  const change = (changes: Partial<Filters>) =>
    onChange({ ...filters, ...changes });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Select
        label={t("filter.result")}
        value={result}
        options={results.map((value) => ({
          value,
          label: t(`filter.${value}`),
        }))}
        onChange={(value) => change({ result: value })}
        className="w-36"
      />
      <Select
        label={t("filter.environment")}
        value={environment}
        options={[
          { value: "", label: t("filter.everywhere") },
          ...environments.map((name) => ({ value: name, label: name })),
        ]}
        onChange={(value) => change({ environment: value })}
        className="w-44"
      />
      <DateField
        label={t("filter.from")}
        value={from}
        max={to || undefined}
        onChange={(day) => change({ from: day })}
      />
      <DateField
        label={t("filter.to")}
        value={to}
        min={from || undefined}
        onChange={(day) => change({ to: day })}
      />
      {JSON.stringify(filters) !== JSON.stringify(noFilters) && (
        <Button look="quiet" onClick={() => onChange(noFilters)}>
          {t("filter.clear")}
        </Button>
      )}
    </div>
  );
}

export function RunsPage({ path }: { path: string }) {
  const { t } = useTranslation("runs");
  const { go } = useNavigation();
  const current = useCurrentRun();
  const [filters, setFilters] = useState(noFilters);
  const [deleting, setDeleting] = useState(false);
  const query = useRuns(path, filters);
  const { data, error, hasNextPage, isFetching, fetchNextPage } = query;
  const [first] = data?.pages ?? [];
  const runs = data?.pages.flatMap((page) => page.runs) ?? [];
  const filtered = JSON.stringify(filters) !== JSON.stringify(noFilters);
  const never = first?.total === 0 && !filtered;
  return (
    <>
      <PageHeader title={t("title")} above={path}>
        {current?.path === path && (
          <Button onClick={() => go({ name: "run" })}>{t("current")}</Button>
        )}
        {first && !never && (
          <Button onClick={() => setDeleting(true)}>{t("deleteOld")}</Button>
        )}
      </PageHeader>
      {error && <FailureText error={error} />}
      {never && <EmptyCard title={t("none")}>{t("noneHelp")}</EmptyCard>}
      {first && !never && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FilterBar
              filters={filters}
              environments={first.environments}
              onChange={setFilters}
            />
            <span role="status" className="text-muted text-xs">
              {t("count", { count: first.total })}
            </span>
          </div>
          {runs.length > 0 ? (
            <RunTable runs={runs} />
          ) : (
            <p className="text-soft">{t("noMatch")}</p>
          )}
          {hasNextPage && !isFetching && <MoreRuns onMore={fetchNextPage} />}
        </>
      )}
      {deleting && (
        <DeleteRunsDialog path={path} onClose={() => setDeleting(false)} />
      )}
    </>
  );
}
