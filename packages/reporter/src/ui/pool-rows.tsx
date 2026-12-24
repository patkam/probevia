import type { PoolUse } from "@probevia/schema";
import { useTranslation } from "react-i18next";

export function PoolRows({ pools = [] }: { pools?: readonly PoolUse[] }) {
  const { t } = useTranslation("report");
  if (pools.length === 0) return null;
  return (
    <ul aria-label={t("poolRows")} className="text-muted text-xs wrap-anywhere">
      {pools.map(({ pool, row, values }) => (
        <li key={`${pool}:${row}`}>
          {t("poolRow", { pool, row })}
          {Object.entries(values).map(([column, value]) => (
            <span key={column} className="ml-2">
              {column} <span className="font-mono">{value}</span>
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}
