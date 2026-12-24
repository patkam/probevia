import type { ComponentProps } from "react";
import { classNames } from "./class-names.js";

const looks = {
  plain: "border-control bg-surface text-ink enabled:hover:bg-hover",
  primary:
    "border-primary-dark bg-primary text-white enabled:hover:bg-primary-dark",
  quiet: "border-transparent bg-transparent enabled:hover:bg-hover-strong",
  danger: "border-control bg-surface text-failed enabled:hover:bg-failed-soft",
} as const;

const sizes = {
  normal: "min-h-7 px-2.5 text-[13px]",
  small: "min-h-6 px-2 text-xs",
} as const;

interface ButtonProps extends ComponentProps<"button"> {
  look?: keyof typeof looks;
  size?: keyof typeof sizes;
}

export function buttonClass(
  look: keyof typeof looks = "plain",
  size: keyof typeof sizes = "normal",
): string {
  return classNames(
    "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border disabled:opacity-45",
    looks[look],
    sizes[size],
  );
}

export function Button({ look, size, className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={classNames(buttonClass(look, size), className)}
      {...props}
    />
  );
}

export function LinkButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={classNames(
        "text-left text-accent underline underline-offset-2",
        className,
      )}
      {...props}
    />
  );
}
