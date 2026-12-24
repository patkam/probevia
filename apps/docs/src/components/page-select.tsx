"use client";

import { ChevronDown } from "lucide-react";
import type { MenuSection } from "../menu";

interface PageSelectProps {
  sections: readonly MenuSection[];
  current: string;
  label: string;
  open?: (path: string) => void;
}

const goTo = (path: string) => location.assign(path);

export function PageSelect({
  sections,
  current,
  label,
  open = goTo,
}: PageSelectProps) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={current}
        onChange={(event) => open(event.target.value)}
        className="h-11 w-full appearance-none truncate rounded border border-border bg-background pr-10 pl-3 text-base"
      >
        {sections.map((section) => (
          <optgroup key={section.title} label={section.title}>
            {section.links.map((link) => (
              <option key={link.href} value={link.href}>
                {link.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <ChevronDown
        size={18}
        aria-hidden="true"
        className="pointer-events-none absolute top-3 right-3 text-muted-foreground"
      />
    </div>
  );
}
