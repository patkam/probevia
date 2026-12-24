import type { ProjectOverview } from "@probevia/protocol";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../app/format.js";
import { Card } from "../../components/ui/card.js";

type Day = ProjectOverview["days"][number];

const smallestTop = 4;

const totalOf = ({ passed, failed }: Day) => passed + failed;

export function topOf(days: readonly Day[]): number {
  const highest = Math.max(smallestTop, ...days.map(totalOf));
  const power = 10 ** Math.floor(Math.log10(highest));
  const step = [1, 2, 4, 6, 8, 10].find((size) => size * power >= highest);
  return (step ?? 10) * power;
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span aria-hidden className={`size-2 rounded-[1px] ${color}`} />
      {label}
    </span>
  );
}

function Column({ day, top }: { day: Day; top: number }) {
  const { t } = useTranslation("dashboard");
  const format = useFormat();
  const { passed, failed } = day;
  const share = (count: number) => ({ height: `${(count / top) * 100}%` });
  const text = t("day", { day: format.day(day.day), passed, failed });
  return (
    <li
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the numbers of a day show on focus as on hover
      tabIndex={0}
      aria-label={text}
      className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded border border-line bg-surface px-2 py-1 text-xs shadow-[0_4px_12px_rgba(0,0,0,0.12)] group-hover:block group-focus:block"
      >
        {text}
      </span>
      {failed > 0 && (
        <span
          style={share(failed)}
          className="w-full max-w-6 rounded-t-[4px] bg-chart-failed group-hover:brightness-110"
        />
      )}
      {failed > 0 && passed > 0 && <span className="h-0.5 shrink-0" />}
      {passed > 0 && (
        <span
          style={share(passed)}
          className={`w-full max-w-6 bg-chart-passed group-hover:brightness-110 ${failed > 0 ? "" : "rounded-t-[4px]"}`}
        />
      )}
    </li>
  );
}

export function DailyResults({ days }: { days: readonly Day[] }) {
  const { t } = useTranslation(["dashboard", "common"]);
  const format = useFormat();
  const top = topOf(days);
  return (
    <Card className="flex min-w-0 flex-[1.4] flex-col gap-2 px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">{t("daily")}</h2>
        <span className="flex gap-3 text-muted text-xs">
          <Key color="bg-chart-passed" label={t("common:passed")} />
          <Key color="bg-chart-failed" label={t("common:failed")} />
        </span>
      </div>
      <div className="grid min-h-[150px] flex-1 grid-cols-[24px_1fr] grid-rows-[1fr_auto] gap-x-2">
        <div
          aria-hidden
          className="flex flex-col justify-between text-right text-[11px] text-muted leading-none tabular-nums"
        >
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>{0}</span>
        </div>
        <div className="relative min-w-0 border-line border-b">
          <span className="absolute inset-x-0 top-0 border-hairline border-t" />
          <span className="absolute inset-x-0 top-1/2 border-hairline border-t" />
          <ol
            aria-label={t("daily")}
            className="absolute inset-0 flex items-end gap-1.5"
          >
            {days.map((day) => (
              <Column key={day.day} day={day} top={top} />
            ))}
          </ol>
        </div>
        <div aria-hidden className="col-start-2 mt-1 flex gap-1.5">
          {days.map(({ day }) => (
            <span
              key={day}
              className="min-w-0 flex-1 text-center text-[11px] text-muted"
            >
              {format.dayOfMonth(day)}
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}
