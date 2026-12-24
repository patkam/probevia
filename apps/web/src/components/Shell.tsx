import type { Locale } from "@probevia/ui/lib/locale";
import { SiteFooter } from "@probevia/ui/SiteFooter";
import { SiteHeader } from "@probevia/ui/SiteHeader";
import type { ReactNode } from "react";
import { footerLinks, languageLinks, navLinks, type WebPage } from "../links";

export function Shell({
  locale,
  page,
  children,
}: {
  locale: Locale;
  page: WebPage;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader
        locale={locale}
        current={page}
        links={navLinks(locale)}
        languageLinks={languageLinks(page)}
      />
      <main id="content">{children}</main>
      <SiteFooter locale={locale} links={footerLinks(locale)} />
    </>
  );
}
