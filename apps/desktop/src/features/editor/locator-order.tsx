import {
  type Locator,
  locatorSchema,
  type SimpleLocator,
} from "@probevia/schema";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useRecording } from "../../app/recording.js";
import { Button } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import {
  joinLocators,
  locatorsIn,
  locatorText,
} from "../inspector/locator-text.js";

const keyOf = (locator: SimpleLocator) => JSON.stringify(locator);

function useCounts(locators: readonly SimpleLocator[]) {
  const call = useCall();
  const attempt = useAttempt();
  const { current } = useRecording();
  const { purpose, recording } = current;
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const canTry = purpose.for === "point" && recording?.status === "paused";
  const tryAll = () =>
    attempt(async () => {
      const found = new Map<string, number>();
      for (const locator of locators) {
        if (!locatorSchema.safeParse(locator).success) continue;
        const { count } = await call("record.tryLocator", { locator });
        found.set(keyOf(locator), count);
      }
      setCounts(found);
    });
  return { canTry, counts, tryAll };
}

export function LocatorOrder({
  locator,
  withoutText,
  onChange,
}: {
  locator: Locator;
  withoutText: boolean;
  onChange(locator: Locator): void;
}) {
  const { t } = useTranslation("editor");
  const locators = locatorsIn(locator);
  const { canTry, counts, tryAll } = useCounts(locators);
  const moved = (from: number, to: number) =>
    locators.toSpliced(from, 1).toSpliced(to, 0, locators[from] ?? locators[0]);
  const isAllowed = ([main]: readonly SimpleLocator[]) =>
    main !== undefined && !(withoutText && "text" in main);
  const change = (next: readonly SimpleLocator[]) =>
    onChange(joinLocators(next));
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-soft">{t("locators")}</span>
      <ol aria-label={t("locators")} className="flex flex-col gap-1">
        {locators.map((item, index) => {
          const number = index + 1;
          const up = moved(index, index - 1);
          const down = moved(index, index + 1);
          const without = locators.toSpliced(index, 1);
          const count = counts.get(keyOf(item));
          return (
            <li
              key={keyOf(item)}
              className="flex items-center gap-1.5 rounded-[3px] border border-line bg-white px-2 py-1"
            >
              <Chip tone={index === 0 ? "accent" : "neutral"}>
                {t(index === 0 ? "mainLocator" : "spareLocator")}
              </Chip>
              <code className="min-w-0 flex-1 select-text font-mono text-xs [overflow-wrap:anywhere]">
                {locatorText(item)}
              </code>
              {count !== undefined && (
                <span className="shrink-0 text-muted text-xs">
                  {t("foundCount", { count })}
                </span>
              )}
              <Button
                look="quiet"
                size="small"
                aria-label={t("locatorUp", { number })}
                disabled={index === 0 || !isAllowed(up)}
                onClick={() => change(up)}
              >
                <ArrowUp size={12} aria-hidden />
              </Button>
              <Button
                look="quiet"
                size="small"
                aria-label={t("locatorDown", { number })}
                disabled={index === locators.length - 1 || !isAllowed(down)}
                onClick={() => change(down)}
              >
                <ArrowDown size={12} aria-hidden />
              </Button>
              <Button
                look="quiet"
                size="small"
                aria-label={t("removeLocator", { number })}
                disabled={!isAllowed(without)}
                onClick={() => change(without)}
              >
                <Trash2 size={12} aria-hidden />
              </Button>
            </li>
          );
        })}
      </ol>
      <p className="text-muted text-xs">{t("locatorsHelp")}</p>
      {canTry && (
        <Button
          size="small"
          className="self-start"
          onClick={() => void tryAll()}
        >
          {t("tryLocators")}
        </Button>
      )}
    </div>
  );
}
