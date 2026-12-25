import type { AppliedMock, MockedRequest, MockUse } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { formatTime } from "./format.js";
import { Note } from "./note.js";

const cell = "px-2.5 py-1.5 text-left align-top";

function Applied({ mock }: { mock: AppliedMock }) {
  const { t } = useTranslation("report");
  return (
    <li className="wrap-anywhere">
      {"preset" in mock
        ? t("mocks.preset", { name: mock.preset })
        : t("mocks.override", { mock: mock.route, response: mock.response })}
    </li>
  );
}

function RequestRow({ request }: { request: MockedRequest }) {
  const { t } = useTranslation("report");
  const { method, url, mock, by, matcher, response, status, durationMs } =
    request;
  return (
    <tr className="border-t border-hairline">
      <td className={`${cell} font-mono`}>{method}</td>
      <td className={`${cell} min-w-28 font-mono wrap-anywhere`}>{url}</td>
      <td className={`${cell} font-mono`}>{mock ?? "-"}</td>
      <td className={cell}>
        {t(`mocks.by.${by}`)}
        {matcher !== undefined && <span className="font-mono"> {matcher}</span>}
      </td>
      <td className={`${cell} font-mono`}>
        {response ?? "-"}
        {request.stale && (
          <span className="block font-sans text-failed-ink">
            {t("mocks.stale")}
          </span>
        )}
      </td>
      <td className={`${cell} tabular-nums`}>{status ?? "-"}</td>
      <td className={`${cell} whitespace-nowrap tabular-nums`}>
        {durationMs === undefined ? "-" : formatTime(durationMs)}
      </td>
    </tr>
  );
}

const columns = [
  "method",
  "url",
  "mock",
  "chosenBy",
  "response",
  "status",
  "time",
] as const;

export function MockPanel({ use }: { use: MockUse }) {
  const { t } = useTranslation("report");
  const { applied, requests } = use;
  return (
    <div className="flex flex-col gap-2 text-xs">
      {applied.length > 0 && (
        <section className="rounded border border-line bg-surface px-3 py-2">
          <h3 className="font-semibold">{t("mocks.applied")}</h3>
          <ul>
            {[...applied.entries()].map(([order, mock]) => (
              <Applied key={order} mock={mock} />
            ))}
          </ul>
        </section>
      )}
      {requests.length === 0 ? (
        <Note>{t("mocks.nothing")}</Note>
      ) : (
        <div className="overflow-x-auto rounded border border-line bg-surface">
          <table aria-label={t("mocks.requests")} className="w-full">
            <thead className="text-muted">
              <tr>
                {columns.map((name) => (
                  <th key={name} scope="col" className={`${cell} font-normal`}>
                    {t(`mocks.${name}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...requests.entries()].map(([order, request]) => (
                <RequestRow key={order} request={request} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
