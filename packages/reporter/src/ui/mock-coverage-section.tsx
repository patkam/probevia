import type { MockviaReport } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import {
  type CoveredMock,
  percentOf,
  unusedWires,
  usedWires,
} from "../mock-coverage.js";

function MockRow({ mock }: { mock: CoveredMock }) {
  const { t } = useTranslation("report");
  const { wires, overrides } = mock;
  const used = usedWires(mock);
  return (
    <tr className="border-t border-hairline">
      <td className="py-1.5 pr-3 align-top font-mono wrap-anywhere">
        {mock.mock}
      </td>
      <td className="py-1.5 pr-3 align-top font-mono wrap-anywhere">
        {mock.method} {mock.url}
      </td>
      <td className="py-1.5 pr-3 align-top whitespace-nowrap tabular-nums">
        {percentOf(used, wires.length)}% ({used}/{wires.length})
      </td>
      <td className="py-1.5 align-top wrap-anywhere">
        {overrides.length > 0 &&
          t("coverage.onlyOverride", {
            responses: overrides.map(({ response }) => response).join(", "),
          })}
      </td>
    </tr>
  );
}

export function MockCoverageSection({ report }: { report: MockviaReport }) {
  const { t } = useTranslation("report");
  const { coverage, project } = report;
  const { used, total, mocks, partial } = coverage;
  const unused = unusedWires(coverage);
  return (
    <details className="rounded border border-line bg-surface px-4 py-2 text-xs">
      <summary className="cursor-pointer text-[13px] font-semibold">
        {t("coverage.heading", {
          percent: percentOf(used, total),
          used,
          total,
        })}
      </summary>
      <div className="flex flex-col gap-3 pt-2">
        <p className="text-muted">
          {t("coverage.project", { project })}
          {partial && ` ${t("coverage.partial")}`}
        </p>
        <div className="overflow-x-auto">
          <table aria-label={t("coverage.byMock")} className="w-full text-left">
            <thead className="text-muted">
              <tr>
                <th scope="col" className="pr-3 font-normal">
                  {t("mocks.mock")}
                </th>
                <th scope="col" className="pr-3 font-normal">
                  {t("coverage.route")}
                </th>
                <th scope="col" className="pr-3 font-normal">
                  {t("coverage.used")}
                </th>
                <th scope="col" className="font-normal">
                  {t("coverage.overrides")}
                </th>
              </tr>
            </thead>
            <tbody>
              {mocks.map((mock) => (
                <MockRow key={mock.mock} mock={mock} />
              ))}
            </tbody>
          </table>
        </div>
        {unused.length > 0 && (
          <section>
            <h3 className="font-semibold">{t("coverage.unused")}</h3>
            <ul className="list-disc pl-5">
              {unused.map(({ mock, matcher, response, status, ...route }) => (
                <li key={`${mock} ${matcher}`} className="wrap-anywhere">
                  {t(
                    matcher === undefined
                      ? "coverage.noDefault"
                      : "coverage.noMatcher",
                    { ...route, matcher, result: status ?? response },
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </details>
  );
}
