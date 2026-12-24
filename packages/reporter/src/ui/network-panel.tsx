import type { Har, HarEntry, TestReport } from "@probevia/schema";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { buttonClass } from "./copy-button.js";
import { formatSize, formatTime } from "./format.js";
import { useReportSource } from "./report-files.js";
import { RequestDetails } from "./request-details.js";
import {
  type StatusGroup,
  shortUrl,
  statusGroupOf,
  typeOf,
} from "./request-text.js";
import { StatusText } from "./status-text.js";

const rowHeight = 28;
const columns =
  "grid grid-cols-[3.25rem_minmax(6rem,1fr)_3.5rem_4.5rem_3.75rem_3.75rem_2rem] items-center gap-2 px-2.5 text-xs";
const field =
  "min-h-7 min-w-0 rounded border border-line bg-surface px-2 text-xs text-ink";
const statusGroups: StatusGroup[] = [
  "2xx",
  "3xx",
  "4xx",
  "5xx",
  "failed",
  "other",
];

interface NetworkPanelProps {
  har: Har;
  test: TestReport;
}

function firstToShow(entries: readonly HarEntry[], failedStep: number) {
  const failed = entries.filter((entry) =>
    ["4xx", "5xx", "failed"].includes(statusGroupOf(entry)),
  );
  return (
    failed.find(({ _probeviaStep }) => _probeviaStep === failedStep) ??
    failed[0] ??
    entries[0]
  );
}

function RequestList({
  entries,
  selected,
  failedStep,
  onSelect,
}: {
  entries: readonly HarEntry[];
  selected: HarEntry | undefined;
  failedStep: number;
  onSelect(entry: HarEntry): void;
}) {
  const { t } = useTranslation("report");
  const scroller = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });
  return (
    <div className="overflow-hidden rounded border border-line bg-surface">
      <div className="overflow-x-auto">
        <div className="min-w-[31rem]">
          <div
            aria-hidden
            className={`${columns} border-b border-line bg-canvas py-1.5 text-muted`}
          >
            <span>Method</span>
            <span>URL</span>
            <span>Status</span>
            <span>{t("network.type")}</span>
            <span className="text-right">{t("network.size")}</span>
            <span className="text-right">{t("network.time")}</span>
            <span className="text-right">Step</span>
          </div>
          <div ref={scroller} className="max-h-72 overflow-y-auto">
            <ul
              aria-label={t("network.requests")}
              className="relative"
              style={{ height: rows.getTotalSize() }}
            >
              {rows.getVirtualItems().map(({ index, start }) => {
                const entry = entries[index] as HarEntry;
                const { request, response, time, _probeviaStep } = entry;
                const highlighted = _probeviaStep === failedStep;
                return (
                  <li
                    key={index}
                    aria-setsize={entries.length}
                    aria-posinset={index + 1}
                    className="absolute inset-x-0 top-0"
                    style={{
                      height: rowHeight,
                      transform: `translateY(${start}px)`,
                    }}
                  >
                    <button
                      type="button"
                      aria-current={entry === selected ? "true" : undefined}
                      onClick={() => onSelect(entry)}
                      className={`${columns} h-full w-full border-b border-hairline text-left aria-[current=true]:bg-accent-wash ${highlighted ? "bg-failed-wash" : "hover:bg-canvas"}`}
                    >
                      <span className="truncate font-mono">
                        {request.method}
                      </span>
                      <span
                        className="truncate font-mono"
                        title={shortUrl(request.url)}
                      >
                        {shortUrl(request.url)}
                      </span>
                      <span className="truncate font-mono">
                        <StatusText response={response} />
                      </span>
                      <span className="truncate text-muted">
                        {typeOf(entry)}
                      </span>
                      <span className="text-right font-mono">
                        {formatSize(response.content.size)}
                      </span>
                      <span className="text-right font-mono">
                        {formatTime(time)}
                      </span>
                      <span className="text-right text-muted">
                        {_probeviaStep ?? "–"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
      {entries.length === 0 && (
        <p className="px-3 py-6 text-center text-xs text-muted">
          {t("network.noMatch")}
        </p>
      )}
    </div>
  );
}

export function NetworkPanel({ har, test }: NetworkPanelProps) {
  const { t } = useTranslation("report");
  const { saveHar } = useReportSource();
  const { entries } = har.log;
  const failedStep =
    test.steps.findIndex(({ status }) => status === "failed") + 1;
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState(() =>
    firstToShow(entries, failedStep),
  );
  const types = useMemo(() => [...new Set(entries.map(typeOf))], [entries]);
  const statuses = useMemo(() => {
    const present = new Set(entries.map(statusGroupOf));
    return statusGroups.filter((group) => present.has(group));
  }, [entries]);
  const shown = useMemo(() => {
    const wanted = text.trim().toLowerCase();
    return entries.filter(
      (entry) =>
        (status === "" || statusGroupOf(entry) === status) &&
        (type === "" || typeOf(entry) === type) &&
        [entry.request.url, shortUrl(entry.request.url)].some((url) =>
          url.toLowerCase().includes(wanted),
        ),
    );
  }, [entries, text, status, type]);
  const bytes = shown.reduce(
    (sum, { response }) => sum + Math.max(0, response.content.size),
    0,
  );
  const current = selected && shown.includes(selected) ? selected : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={text}
          onChange={({ target }) => setText(target.value)}
          aria-label={t("network.searchUrl")}
          placeholder={t("network.searchUrl")}
          className={`${field} flex-1 basis-40`}
        />
        <select
          value={status}
          onChange={({ target }) => setStatus(target.value)}
          aria-label="Status"
          className={field}
        >
          <option value="">{t("network.anyStatus")}</option>
          {statuses.map((group) => (
            <option key={group} value={group}>
              {t(`network.groups.${group}`)}
            </option>
          ))}
        </select>
        <select
          value={type}
          onChange={({ target }) => setType(target.value)}
          aria-label={t("network.type")}
          className={field}
        >
          <option value="">{t("network.anyType")}</option>
          {types.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => saveHar(har, test)}
          className={buttonClass}
        >
          Save HAR
        </button>
      </div>
      <p className="text-xs text-muted">
        {t("network.summary", {
          shown: shown.length,
          total: entries.length,
          size: formatSize(bytes),
        })}{" "}
        · {t("network.harWarning")}
      </p>
      <RequestList
        entries={shown}
        selected={current}
        failedStep={failedStep}
        onSelect={setSelected}
      />
      {current && (
        <RequestDetails
          entry={current}
          inFailedStep={failedStep > 0 && current._probeviaStep === failedStep}
        />
      )}
    </div>
  );
}
