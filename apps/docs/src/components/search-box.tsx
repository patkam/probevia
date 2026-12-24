"use client";

import { cn, type Language } from "@probevia/ui";
import { Search } from "lucide-react";
import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import { search } from "../search";
import type { SearchEntry } from "../search-index";

interface SearchBoxProps {
  language: Language;
  labels: { search: string; none: string; failed: string };
  open?: (path: string) => void;
}

const goTo = (path: string) => location.assign(path);

export function SearchBox({ language, labels, open = goTo }: SearchBoxProps) {
  const id = useId();
  const loading = useRef(false);
  const [entries, setEntries] = useState<SearchEntry[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(false);
  const results = useMemo(() => search(entries ?? [], query), [entries, query]);

  const load = async () => {
    setShown(true);
    if (loading.current) return;
    loading.current = true;
    try {
      const response = await fetch(`/${language}/search.json`);
      setEntries((await response.json()) as SearchEntry[]);
      setFailed(false);
    } catch {
      loading.current = false;
      setFailed(true);
    }
  };

  const pathOf = ({ page, anchor }: SearchEntry) =>
    `/${language}/${page}${anchor ? `#${anchor}` : ""}`;

  const press = (event: KeyboardEvent) => {
    if (event.key === "Escape") setShown(false);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && results.length > 0) {
      event.preventDefault();
      setActive((active + step + results.length) % results.length);
    }
    const chosen = results[active];
    if (event.key === "Enter" && chosen) {
      event.preventDefault();
      setShown(false);
      open(pathOf(chosen.entry));
    }
  };

  const isOpen = shown && query.trim() !== "" && (failed || Boolean(entries));
  const nothing = failed ? labels.failed : labels.none;
  return (
    <search
      className="relative block"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShown(false);
      }}
    >
      <Search
        size={16}
        aria-hidden="true"
        className="absolute top-3.5 left-3 text-muted-foreground"
      />
      <input
        type="search"
        role="combobox"
        value={query}
        placeholder={labels.search}
        aria-label={labels.search}
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-activedescendant={
          isOpen && results.length > 0 ? `${id}-${active}` : undefined
        }
        onFocus={load}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setShown(true);
        }}
        onKeyDown={press}
        className="h-11 w-full rounded border border-border bg-background pr-3 pl-9 text-base"
      />
      <div
        hidden={!isOpen}
        className="absolute inset-x-0 top-full z-10 mt-1 max-h-[70vh] overflow-y-auto rounded border border-border bg-background shadow-lg md:right-auto md:w-105"
      >
        <div id={`${id}-list`} role="listbox" aria-label={labels.search}>
          {results.map(({ entry, excerpt }, index) => (
            <a
              key={pathOf(entry)}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              tabIndex={-1}
              href={pathOf(entry)}
              onClick={() => setShown(false)}
              className={cn(
                "block border-border border-b px-3 py-2.5 no-underline last:border-b-0 hover:bg-muted",
                index === active && "bg-muted",
              )}
            >
              <span className="block font-medium text-[15px] text-foreground">
                {entry.heading || entry.title}
              </span>
              <span className="block text-[13px] text-muted-foreground">
                {entry.heading ? `${entry.title} · ` : ""}
                {excerpt}
              </span>
            </a>
          ))}
        </div>
        {results.length === 0 ? (
          <p role="status" className="px-3 py-2.5 text-[15px]">
            {nothing}
          </p>
        ) : null}
      </div>
    </search>
  );
}
