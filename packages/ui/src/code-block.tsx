import type { ReactNode } from "react";
import { cn } from "./cn";
import { CopyButton } from "./copy-button";

interface CodeBlockProps {
  code: string;
  copyLabel: string;
  copiedLabel: string;
  title?: string | undefined;
  children?: ReactNode;
  className?: string;
}

export function CodeBlock({
  code,
  copyLabel,
  copiedLabel,
  title,
  children,
  className,
}: CodeBlockProps) {
  return (
    <figure
      className={cn(
        "min-w-0 overflow-hidden rounded border border-border bg-code",
        className,
      )}
    >
      <figcaption className="flex items-center justify-between gap-3 border-border border-b py-1.5 pr-1.5 pl-4 text-muted-foreground text-sm">
        <span className="min-w-0 truncate font-mono text-[13px]">{title}</span>
        <CopyButton text={code} label={copyLabel} done={copiedLabel} />
      </figcaption>
      <pre
        // biome-ignore lint/a11y/noNoninteractiveTabindex: long lines scroll with the keyboard
        tabIndex={0}
        className="overflow-x-auto px-4 py-3.5 font-mono text-[13.5px] leading-relaxed"
      >
        {children ?? <code>{code}</code>}
      </pre>
    </figure>
  );
}
