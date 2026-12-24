import type { PoolRow, PoolSummary } from "@probevia/protocol";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import { Segmented } from "../../components/ui/segmented.js";

const allAtOnce = 500;
const rowHeight = 34;
const tones = {
  available: "passed",
  reserved: "warning",
  used: "neutral",
} as const;
const filters = ["all", "free", "used"] as const;

type Filter = (typeof filters)[number];

const isShown = ({ status }: PoolRow, filter: Filter) =>
  filter === "all" || (filter === "free") === (status === "available");

const lineClass = "flex items-center gap-2 px-2.5";

function Row({
  row,
  columns,
  index,
  onRelease,
}: {
  row: PoolRow;
  columns: PoolSummary["columns"];
  index: number;
  onRelease(row: PoolRow): void;
}) {
  const { t } = useTranslation("pools");
  const { go } = useNavigation();
  const { status, values, number, runId, testName = "" } = row;
  return (
    <tr
      aria-rowindex={index + 2}
      style={{ height: rowHeight }}
      className={`${lineClass} border-hairline border-b text-xs`}
    >
      {columns.map(({ name, secret }) => (
        <td
          key={name}
          title={secret ? t("hidden") : undefined}
          className={`min-w-0 flex-1 select-text truncate font-mono ${status === "used" ? "text-muted" : ""}`}
        >
          {secret ? "••••••" : values[name]}
        </td>
      ))}
      <td className="w-20 shrink-0">
        <Chip tone={tones[status]}>{t(`state.${status}`)}</Chip>
      </td>
      <td className="flex w-[210px] shrink-0 items-center gap-1.5">
        {status === "available" && <span className="text-muted">{"—"}</span>}
        {status === "reserved" && (
          <>
            <span className="min-w-0 flex-1 truncate text-muted">
              {t("running", { test: testName })}
            </span>
            <Button
              size="small"
              aria-label={t("releaseRow", { number })}
              onClick={() => onRelease(row)}
            >
              {t("release")}
            </Button>
          </>
        )}
        {status === "used" && runId !== undefined && (
          <LinkButton
            className="min-w-0 truncate"
            onClick={() => go({ name: "result", runId })}
          >
            {testName}
          </LinkButton>
        )}
      </td>
    </tr>
  );
}

export function PoolTable({
  path,
  environment,
  pool: { name, columns },
  rows,
}: {
  path: string;
  environment: string | undefined;
  pool: PoolSummary;
  rows: readonly PoolRow[];
}) {
  const { t } = useTranslation("pools");
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const [filter, setFilter] = useState<Filter>("all");
  const box = useRef<HTMLDivElement>(null);
  const shown = rows.filter((row) => isShown(row, filter));
  const inParts = shown.length > allAtOnce;
  const virtual = useVirtualizer({
    count: shown.length,
    enabled: inParts,
    getScrollElement: () => box.current,
    estimateSize: () => rowHeight,
    overscan: 10,
  });
  const visible = inParts
    ? virtual.getVirtualItems().map(({ index }) => index)
    : shown.map((_, index) => index);
  const before = (visible[0] ?? 0) * rowHeight;
  const after = (shown.length - 1 - (visible.at(-1) ?? -1)) * rowHeight;
  const release = ({ key }: PoolRow) =>
    void attempt(async () => {
      await call("pool.release", {
        path,
        pool: name,
        rows: [key],
        ...(environment === undefined ? {} : { environment }),
      });
      await refresh(path);
    });
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Segmented<Filter>
          label={t("status")}
          value={filter}
          options={filters.map((value) => ({
            value,
            label: t(`filter.${value}`),
          }))}
          onChange={setFilter}
        />
        <span className="text-muted text-xs">
          {t("shown", { shown: shown.length, total: rows.length })}
        </span>
      </div>
      <div
        ref={box}
        className="max-h-[320px] overflow-y-auto rounded border border-line"
      >
        <table
          aria-label={name}
          aria-rowcount={shown.length + 1}
          className="block w-full"
        >
          <thead className="sticky top-0 z-10 block">
            <tr
              className={`${lineClass} border-line border-b bg-[#f4f5f6] py-1.5 text-left text-[11px] text-muted [&_th]:font-medium`}
            >
              {columns.map((column) => (
                <th
                  key={column.name}
                  scope="col"
                  className="min-w-0 flex-1 truncate font-mono"
                >
                  {column.name}
                </th>
              ))}
              <th scope="col" className="w-20 shrink-0">
                {t("status")}
              </th>
              <th scope="col" className="w-[210px] shrink-0">
                {t("usedIn")}
              </th>
            </tr>
          </thead>
          <tbody
            className="block"
            style={{ paddingTop: before, paddingBottom: after }}
          >
            {visible.map((index) => {
              const row = shown[index] as PoolRow;
              return (
                <Row
                  key={row.key}
                  row={row}
                  columns={columns}
                  index={index}
                  onRelease={release}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
