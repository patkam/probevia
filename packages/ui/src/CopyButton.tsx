"use client";

import { useEffect, useState } from "react";

export type CopyButtonProps = {
  text: string;
  label: string;
  doneLabel: string;
};

export function CopyButton({ text, label, doneLabel }: CopyButtonProps) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button
      className="cb"
      type="button"
      aria-live="polite"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(
          () => setDone(true),
          () => setDone(false),
        );
      }}
    >
      {done ? doneLabel : label}
    </button>
  );
}
