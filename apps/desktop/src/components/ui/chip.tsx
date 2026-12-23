import type { ComponentProps, ReactNode } from "react";
import { classNames } from "./class-names.js";

const tones = {
  neutral: "bg-hairline text-soft",
  accent: "bg-accent-soft text-[#234a8c]",
  passed: "bg-passed-soft text-passed",
  failed: "bg-failed-soft text-failed",
  warning: "bg-warning-soft text-[#6b5210]",
} as const;

export type Tone = keyof typeof tones;

const chipClass =
  "inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] px-1.5 text-[11px] leading-[18px]";

export function Chip({
  tone = "neutral",
  children,
}: {
  tone?: Tone;
  children: ReactNode;
}) {
  return <span className={classNames(chipClass, tones[tone])}>{children}</span>;
}

export function ChipButton({
  pressed,
  ...props
}: ComponentProps<"button"> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={classNames(
        chipClass,
        "min-h-6",
        tones[pressed ? "accent" : "neutral"],
      )}
      {...props}
    />
  );
}
