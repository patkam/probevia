"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "./cn";

interface CopyButtonProps {
  text: string;
  label: string;
  done: string;
  className?: string;
}

const messageTime = 2000;

export function CopyButton({ text, label, done, className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), messageTime);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  const Icon = copied ? Check : Copy;

  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded border border-border bg-background px-2.5 text-foreground text-sm hover:bg-muted",
        className,
      )}
    >
      <Icon size={15} aria-hidden="true" />
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}
