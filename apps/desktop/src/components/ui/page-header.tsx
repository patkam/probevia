import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  above?: ReactNode;
  children?: ReactNode;
}

export function PageHeader({ title, above, children }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5 border-line border-b pb-2.5">
      <div className="min-w-0">
        {above && (
          <div className="min-w-0 truncate text-[11px] text-muted">{above}</div>
        )}
        <h1 className="select-text font-semibold text-[15px]">{title}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}
