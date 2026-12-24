import type { HarEntry, HarPair } from "@probevia/schema";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CopyButton } from "./copy-button.js";
import { useEngineText } from "./engine-text.js";
import { formatSize, formatTime } from "./format.js";
import { isText, rawQuery, readable, toCurl, typeOf } from "./request-text.js";
import { StatusText } from "./status-text.js";

const longestShown = 100_000;
const tabs = ["headers", "request", "response"] as const;

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-muted">{title}</h4>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="text-xs text-muted">{children}</p>;
}

function Pairs({ pairs }: { pairs: readonly HarPair[] }) {
  const { t } = useTranslation("report");
  if (pairs.length === 0) return <Empty>{t("network.none")}</Empty>;
  const rows = pairs.map((pair, index) => ({ ...pair, id: index }));
  return (
    <dl className="grid grid-cols-[minmax(7rem,12rem)_minmax(0,1fr)] gap-x-3 gap-y-0.5 font-mono text-xs">
      {rows.map(({ id, name, value }) => (
        <div key={id} className="contents">
          <dt className="text-muted wrap-anywhere">{name}</dt>
          <dd className="wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Body({ text }: { text: string }) {
  const { t } = useTranslation("report");
  const shown = readable(text);
  return (
    <>
      <pre className="max-h-80 overflow-auto rounded bg-console px-2.5 py-2 font-mono text-xs whitespace-pre-wrap text-console-ink wrap-anywhere">
        {shown.slice(0, longestShown)}
      </pre>
      {shown.length > longestShown && <Empty>{t("network.cut")}</Empty>}
    </>
  );
}

function HeadersTab({ entry }: { entry: HarEntry }) {
  const { t } = useTranslation("report");
  return (
    <>
      <Section title={t("network.requestHeaders")}>
        <Pairs pairs={entry.request.headers} />
      </Section>
      <Section title={t("network.responseHeaders")}>
        <Pairs pairs={entry.response.headers} />
      </Section>
    </>
  );
}

function RequestTab({ entry }: { entry: HarEntry }) {
  const { t } = useTranslation("report");
  const { request } = entry;
  const { queryString, postData, url } = request;
  const query = rawQuery(url);
  const text = postData?.text;
  return (
    <>
      <div>
        <CopyButton label={t("network.copyCurl")} text={toCurl(request)} />
      </div>
      <Section
        title={t("network.query")}
        action={
          query && <CopyButton label={t("network.copyQuery")} text={query} />
        }
      >
        <Pairs pairs={queryString} />
      </Section>
      <Section
        title={t("network.requestBody")}
        action={
          text && <CopyButton label={t("network.copyBody")} text={text} />
        }
      >
        {text ? (
          <Body text={text} />
        ) : (
          <Empty>{postData?.comment ?? t("network.none")}</Empty>
        )}
      </Section>
    </>
  );
}

function ResponseTab({ entry }: { entry: HarEntry }) {
  const { t } = useTranslation("report");
  const say = useEngineText();
  const { content } = entry.response;
  const { text = "", comment, mimeType, size } = content;
  const shown = isText(content) && text !== "";
  const reason =
    size > 0
      ? t("network.binary", { type: mimeType, size: formatSize(size) })
      : t("network.none");
  return (
    <Section
      title={t("network.responseBody")}
      action={shown && <CopyButton label={t("network.copyBody")} text={text} />}
    >
      {shown ? (
        <Body text={text} />
      ) : (
        <Empty>
          {[reason, say(comment ?? "")].filter(Boolean).join(" · ")}
        </Empty>
      )}
    </Section>
  );
}

const panels = {
  headers: HeadersTab,
  request: RequestTab,
  response: ResponseTab,
};

export function RequestDetails({
  entry,
  inFailedStep,
}: {
  entry: HarEntry;
  inFailedStep: boolean;
}) {
  const { t } = useTranslation("report");
  const id = useId();
  const [tab, setTab] = useState<(typeof tabs)[number]>("headers");
  const { request, response, time, _probeviaStep: step } = entry;
  const Panel = panels[tab];
  const move = (event: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (by === undefined) return;
    const next = tabs.at((tabs.indexOf(tab) + by) % tabs.length) ?? tab;
    setTab(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };
  return (
    <section
      aria-label={t("network.details")}
      className="flex flex-col gap-2 rounded border border-line bg-surface px-3 py-2.5"
    >
      <p className="font-mono text-xs wrap-anywhere">
        {request.method} {request.url}
      </p>
      <p className="text-xs text-muted wrap-anywhere">
        <StatusText response={response} /> {response.statusText} ·{" "}
        {typeOf(entry)} · {formatSize(response.content.size)} ·{" "}
        {formatTime(time)}
        {step !== undefined && ` · ${t("network.duringStep", { step })}`}
      </p>
      {response._failureText && (
        <p className="font-mono text-xs text-failed-ink wrap-anywhere">
          {response._failureText}
        </p>
      )}
      {inFailedStep && (
        <p className="text-xs text-failed-ink">{t("network.inFailedStep")}</p>
      )}
      <div
        role="tablist"
        aria-label={t("network.details")}
        className="flex border-b border-line"
      >
        {tabs.map((name) => (
          <button
            key={name}
            id={`${id}-${name}`}
            type="button"
            role="tab"
            aria-selected={name === tab}
            aria-controls={`${id}-panel`}
            tabIndex={name === tab ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={move}
            className="-mb-px border-b-2 border-transparent px-3 py-1.5 text-xs text-soft aria-selected:border-accent aria-selected:font-semibold aria-selected:text-ink"
          >
            {t(`network.tabs.${name}`)}
          </button>
        ))}
      </div>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${tab}`}
        className="flex flex-col gap-3"
      >
        <Panel entry={entry} />
      </div>
    </section>
  );
}
