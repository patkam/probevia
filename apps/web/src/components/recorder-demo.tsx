"use client";

import { cn } from "@probevia/ui";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useReducer } from "react";

const stepNames = ["open", "click", "type", "press", "check"] as const;
const menuNames = [
  "dashboard",
  "tests",
  "flows",
  "pools",
  "runs",
  "settings",
] as const;

const lastTick = stepNames.length * 2 + 1;
const recordTime = 750;
const runTime = 450;

export function stageAt(tick: number) {
  const recorded = Math.min(tick, stepNames.length);
  const passed = Math.max(0, tick - stepNames.length - 1);
  const state =
    tick >= lastTick
      ? ("passed" as const)
      : tick > stepNames.length
        ? ("running" as const)
        : ("recording" as const);
  return { recorded, passed, state };
}

const looks = {
  recording: "text-failed",
  running: "text-accent-foreground",
  passed: "text-passed",
};

const wantsLessMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export function RecorderDemo() {
  const text = useTranslations("demo");
  const [tick, advance] = useReducer(
    (now: number, to?: number) => to ?? now + 1,
    lastTick,
  );
  const { recorded, passed, state } = stageAt(tick);

  useEffect(() => {
    if (!wantsLessMotion()) advance(0);
  }, []);

  useEffect(() => {
    if (tick >= lastTick) return;
    const wait = tick < stepNames.length ? recordTime : runTime;
    const timer = setTimeout(() => advance(undefined), wait);
    return () => clearTimeout(timer);
  }, [tick]);

  return (
    <div className="overflow-hidden rounded-[7px] border border-border bg-background text-[13px] leading-normal shadow-[0_18px_40px_-18px_rgba(35,25,65,.35)]">
      <p className="sr-only">{text("description")}</p>
      <div aria-hidden="true">
        <div className="flex h-8.5 items-center justify-center border-border border-b bg-muted text-muted-foreground">
          {`Probevia — ${text("project")}`}
        </div>
        <div className="grid sm:grid-cols-[150px_minmax(0,1fr)]">
          <ul className="hidden border-border border-r bg-muted px-2 py-2.5 sm:block">
            {menuNames.map((name) => (
              <li
                key={name}
                className={cn(
                  "rounded-[3px] px-2 py-1",
                  name === "tests"
                    ? "bg-accent font-medium text-accent-foreground"
                    : "text-muted-foreground",
                )}
              >
                {text(`menu.${name}`)}
              </li>
            ))}
          </ul>
          <div className="px-4 pt-3.5 pb-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-[15px]">{text("test")}</p>
              <span
                className={cn(
                  "rounded-[3px] border border-current px-2 py-0.5 text-xs",
                  looks[state],
                )}
              >
                {text(state)}
              </span>
            </div>
            <ol className="mt-2.5 min-h-50 rounded border border-border">
              {stepNames.slice(0, recorded).map((name, index) => (
                <li
                  key={name}
                  className="flex items-center gap-2.5 border-border border-b px-2.5 py-2 last:border-b-0"
                >
                  <span className="w-3 text-right text-muted-foreground text-xs">
                    {index + 1}
                  </span>
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border",
                      index < passed
                        ? "border-passed bg-passed text-background"
                        : "border-border",
                    )}
                  >
                    {index < passed ? (
                      <Check size={11} strokeWidth={3} />
                    ) : null}
                  </span>
                  <span className="min-w-0 truncate">
                    {text(`steps.${name}.action`)}{" "}
                    <b className="font-semibold">
                      {text(`steps.${name}.target`)}
                    </b>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
      <div className="flex min-h-10 items-center justify-between gap-3 border-border border-t bg-muted px-3 py-1.5">
        <span className="text-passed" aria-hidden="true">
          {state === "passed" ? text("summary") : null}
        </span>
        <button
          type="button"
          onClick={() => advance(0)}
          className="min-h-7 rounded-[3px] border border-border bg-background px-2.5 text-xs hover:bg-muted-strong"
        >
          {text("again")}
        </button>
      </div>
    </div>
  );
}
