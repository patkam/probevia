import type { StepReport } from "@probevia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CopyButton } from "./copy-button.js";
import { Note } from "./note.js";
import { type StoredItem, storageAt } from "./storage-state.js";

const shortValue = 120;
const hiddenValue = "••••";
const groups = [
  { type: "localStorage", title: "localStorage" },
  { type: "sessionStorage", title: "sessionStorage" },
  { type: "cookie", title: "Cookies" },
] as const;

function Item({ item }: { item: StoredItem }) {
  const { t } = useTranslation("report");
  const { key, value = "", scope, httpOnly, change, fresh } = item;
  const [open, setOpen] = useState(false);
  const long = value.length > shortValue;
  const removed = change === "removed";
  const background = removed ? "bg-failed-wash" : "bg-passed-wash";
  return (
    <li
      className={`flex flex-wrap gap-x-3 border-b border-hairline px-2.5 py-1.5 text-xs last:border-b-0 ${fresh ? background : ""}`}
    >
      <span className="w-40 shrink-0 font-mono text-soft wrap-anywhere">
        {key}
      </span>
      <span className="flex min-w-40 flex-1 flex-col items-start gap-1">
        <span
          className={`max-h-64 max-w-full overflow-y-auto font-mono wrap-anywhere ${removed ? "text-muted line-through" : ""}`}
        >
          {long && !open ? `${value.slice(0, shortValue)}…` : value}
        </span>
        {long && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="text-accent underline"
          >
            {t(open ? "storage.less" : "storage.more")}
          </button>
        )}
      </span>
      {(httpOnly || scope !== undefined) && (
        <span className="text-muted">
          {[scope, httpOnly && "HttpOnly"].filter(Boolean).join(" · ")}
        </span>
      )}
      {fresh && (
        <span
          className={`font-semibold ${removed ? "text-failed-ink" : "text-passed"}`}
        >
          {t(`storage.${change}`)}
        </span>
      )}
      {value !== "" && value !== hiddenValue && (
        <CopyButton
          label={t("copy")}
          name={t("storage.copy", { key })}
          text={value}
        />
      )}
    </li>
  );
}

export function StoragePanel({
  steps,
  selected,
  enabled,
}: {
  steps: readonly StepReport[];
  selected: number;
  enabled: boolean;
}) {
  const { t } = useTranslation("report");
  if (!enabled) return <Note>{t("storage.off")}</Note>;
  const state = storageAt(steps, selected);
  if (!state) return <Note>{t("storage.notYet")}</Note>;
  const read = steps[selected]?.storage !== undefined;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted wrap-anywhere">
        {t(read ? "storage.after" : "storage.before", { step: selected + 1 })}{" "}
        <span className="font-mono">{state.origin}</span>
      </p>
      {groups.map(({ type, title }) => {
        const items = state.items.filter((item) => item.type === type);
        const count = items.filter(({ change }) => change !== "removed").length;
        return (
          <section
            key={type}
            aria-label={title}
            className="overflow-hidden rounded border border-line bg-surface"
          >
            <h3 className="flex justify-between border-b border-line bg-canvas px-2.5 py-1.5 text-xs">
              <span className="font-semibold">{title}</span>
              <span className="text-muted">
                {t("storage.count", { count })}
              </span>
            </h3>
            {items.length === 0 ? (
              <p className="px-2.5 py-1.5 text-xs text-muted">
                {t("storage.empty")}
              </p>
            ) : (
              <ul>
                {items.map((item) => (
                  <Item key={item.id} item={item} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
