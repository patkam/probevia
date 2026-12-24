import type { Locale } from "@probevia/ui/lib/locale";
import { SiteFooter } from "@probevia/ui/SiteFooter";
import { SiteHeader } from "@probevia/ui/SiteHeader";
import type { ReactNode } from "react";
import { footerLinks, languageLinks, navLinks } from "../links";
import type { DocId } from "../pages";
import { searchEntries } from "../search";
import { readSource } from "../source";
import { DocsNav, DocsSelect } from "./DocsNav";

export function DocsShell({
  locale,
  current,
  children,
}: {
  locale: Locale;
  current?: DocId;
  children: ReactNode;
}) {
  const entries = searchEntries(locale, (id) => readSource(locale, id));
  return (
    <>
      <SiteHeader
        locale={locale}
        current="docs"
        links={navLinks(locale)}
        languageLinks={languageLinks(current)}
      />
      <main id="content" className="wrap docs">
        <DocsNav locale={locale} current={current} entries={entries} />
        <div>
          <DocsSelect locale={locale} current={current} entries={entries} />
          {children}
        </div>
      </main>
      <SiteFooter locale={locale} links={footerLinks(locale)} />
    </>
  );
}
