import { cn } from "@probevia/ui";
import type { ReactNode } from "react";

interface SectionProps {
  heading: string;
  lead?: string;
  band?: boolean;
  children: ReactNode;
}

export function Section({ heading, lead, band, children }: SectionProps) {
  return (
    <section
      className={cn(
        "py-14 md:py-18",
        band && "border-border border-y bg-muted",
      )}
    >
      <div className="mx-auto max-w-300 px-5">
        <h2 className="text-[28px] md:text-4xl">{heading}</h2>
        {lead ? (
          <p className="mt-3 max-w-[40em] text-[17px] text-muted-foreground">
            {lead}
          </p>
        ) : null}
        {children}
      </div>
    </section>
  );
}
