import { useTranslation } from "react-i18next";

export interface NamedRow {
  number: number;
  label: string;
}

export function useRowTitle(): (row: NamedRow) => string {
  const { t } = useTranslation("report");
  return ({ number, label }) =>
    label === "" ? t("row", { number }) : t("namedRow", { number, label });
}
