import type { ComponentProps, ReactNode } from "react";
import { classNames } from "./class-names.js";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={classNames("rounded border border-line bg-surface", className)}
      {...props}
    />
  );
}

export function EmptyCard({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-start gap-2.5 p-7">
      <h2 className="font-semibold text-[15px]">{title}</h2>
      <div className="max-w-[640px] text-soft">{children}</div>
      {actions && <div className="flex flex-wrap gap-1.5">{actions}</div>}
    </Card>
  );
}

export function Notice({
  tone,
  title,
  children,
}: {
  tone: "warning" | "failed" | "passed";
  title: ReactNode;
  children?: ReactNode;
}) {
  const colors = {
    warning: "border-warning-line bg-warning-soft",
    failed: "border-failed-line bg-failed-soft",
    passed: "border-passed-line bg-passed-soft",
  };
  return (
    <div
      role={tone === "failed" ? "alert" : "status"}
      className={classNames(
        "flex flex-col gap-1 rounded border px-3 py-2",
        colors[tone],
      )}
    >
      <strong className="font-semibold">{title}</strong>
      {children}
    </div>
  );
}
