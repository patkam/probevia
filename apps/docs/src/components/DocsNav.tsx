"use client";

import type { Locale } from "@probevia/ui/lib/locale";
import { useState } from "react";
import { docPath } from "../links";
import type { DocId, Section } from "../pages";
import { findPages, type SearchEntry } from "../search";
import { docsText } from "../text";

function SectionList({
  entries,
  section,
  locale,
  current,
}: {
  entries: SearchEntry[];
  section: Section;
  locale: Locale;
  current?: DocId;
}) {
  const text = docsText[locale];
  return (
    <>
      <h4>
        {section === "qa" ? text.qa : text.dev}
        <small>{section === "qa" ? text.qaNote : text.devNote}</small>
      </h4>
      {entries
        .filter((entry) => entry.section === section)
        .map((entry) => (
          <a
            key={entry.id}
            href={docPath(locale, entry.id)}
            aria-current={entry.id === current ? "page" : undefined}
          >
            {entry.title}
          </a>
        ))}
    </>
  );
}

export function DocsNav({
  locale,
  current,
  entries,
}: {
  locale: Locale;
  current?: DocId;
  entries: SearchEntry[];
}) {
  const text = docsText[locale];
  const [query, setQuery] = useState("");
  const found = query.trim() ? findPages(entries, query) : undefined;
  return (
    <aside className="dnav" aria-label={text.title}>
      <label
        className="small"
        htmlFor="docs-search"
        style={{ display: "block", marginBottom: 6 }}
      >
        {text.search}
      </label>
      <input
        id="docs-search"
        type="search"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {found ? (
        <div className="dresults" role="status">
          {found.length === 0 ? (
            <p className="small" style={{ marginTop: 14 }}>
              {text.none}
            </p>
          ) : (
            found.map((entry) => (
              <a key={entry.id} href={docPath(locale, entry.id)}>
                {entry.title}
                <small>{entry.summary}</small>
              </a>
            ))
          )}
        </div>
      ) : (
        <nav aria-label={text.title}>
          <SectionList
            entries={entries}
            section="qa"
            locale={locale}
            current={current}
          />
          <SectionList
            entries={entries}
            section="dev"
            locale={locale}
            current={current}
          />
        </nav>
      )}
    </aside>
  );
}

export function DocsSelect({
  locale,
  current,
  entries,
  go = (path) => window.location.assign(path),
}: {
  locale: Locale;
  current?: DocId;
  entries: SearchEntry[];
  go?: (path: string) => void;
}) {
  const text = docsText[locale];
  return (
    <div className="dsel">
      <label className="small" htmlFor="docs-jump">
        {text.jump}
      </label>
      <select
        id="docs-jump"
        value={current ?? ""}
        onChange={(event) =>
          go(docPath(locale, event.target.value || undefined))
        }
      >
        <option value="">{text.title}</option>
        {entries.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.title}
          </option>
        ))}
      </select>
    </div>
  );
}
