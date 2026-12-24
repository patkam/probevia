"use client";

import { cn, LinkButton } from "@probevia/ui";
import type { ReactNode } from "react";
import { type System, useSystem } from "../system";

export interface DownloadFile {
  label: string;
  details: string;
  url: string;
  action: string;
  actionLabel: string;
  sha256?: string | undefined;
}

export interface DownloadCard {
  system: Exclude<System, "other">;
  title: string;
  needs: readonly string[];
  choose?: string | undefined;
  files: readonly DownloadFile[];
  help: ReactNode;
}

interface DownloadCardsProps {
  cards: readonly DownloadCard[];
  yours: string;
}

export function DownloadCards({ cards, yours }: DownloadCardsProps) {
  const system = useSystem();
  const sorted = cards.toSorted(
    (a, b) => Number(b.system === system) - Number(a.system === system),
  );
  return (
    <div className="mt-7 grid gap-6 md:grid-cols-2">
      {sorted.map((card) => {
        const matches = card.system === system;
        return (
          <section
            key={card.system}
            aria-label={card.title}
            className={cn(
              "flex min-w-0 flex-col gap-3.5 rounded-md border p-6",
              matches
                ? "border-accent-foreground ring-1 ring-accent-foreground"
                : "border-border",
            )}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-[22px]">{card.title}</h2>
              {matches ? (
                <span className="font-medium text-accent-foreground text-sm">
                  {yours}
                </span>
              ) : null}
            </div>
            <ul className="list-disc pl-5 text-[15px] text-muted-foreground">
              {card.needs.map((need) => (
                <li key={need}>{need}</li>
              ))}
            </ul>
            {card.choose ? <p className="text-[15px]">{card.choose}</p> : null}
            {card.files.map((file) => (
              <div key={file.url} className="rounded bg-muted px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p>
                    {file.label}
                    <span className="block text-muted-foreground text-sm">
                      {file.details}
                    </span>
                  </p>
                  <LinkButton
                    href={file.url}
                    aria-label={file.actionLabel}
                    variant={matches ? "default" : "outline"}
                  >
                    {file.action}
                  </LinkButton>
                </div>
                {file.sha256 ? (
                  <p className="mt-2 break-all font-mono text-muted-foreground text-xs">
                    {`SHA-256 ${file.sha256}`}
                  </p>
                ) : null}
              </div>
            ))}
            <div className="text-[15px] text-muted-foreground">{card.help}</div>
          </section>
        );
      })}
    </div>
  );
}
