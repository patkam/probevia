import { cn, type Language, SiteFooter, SiteHeader } from "@probevia/ui";
import type { ReactNode } from "react";
import { repository, webLink } from "../addresses";
import { menuOf } from "../menu";
import { messagesOf } from "../messages";
import { PageSelect } from "./page-select";
import { SearchBox } from "./search-box";

interface DocsFrameProps {
  language: Language;
  path: string;
  children: ReactNode;
}

export function DocsFrame({ language, path, children }: DocsFrameProps) {
  const { nav, search, footer, theme } = messagesOf(language);
  const menu = menuOf(language);
  const home = `/${language}`;
  const overview = { label: nav.overview, href: home };
  return (
    <>
      <SiteHeader
        home={webLink(language)}
        links={[
          { label: nav.home, href: webLink(language) },
          { label: nav.docs, href: home, current: true },
          { label: nav.download, href: webLink(language, "/download") },
          { label: nav.changelog, href: webLink(language, "/changelog") },
        ]}
        language={language}
        path={path}
        labels={{
          menu: nav.menu,
          language: nav.language,
          home: nav.homeLabel,
          skip: nav.skip,
        }}
        themeLabels={theme}
      >
        <a
          href={repository}
          className="hidden rounded px-3 py-2 text-[15px] text-foreground no-underline hover:bg-muted sm:block"
        >
          GitHub
        </a>
      </SiteHeader>
      <div className="mx-auto grid max-w-300 gap-x-10 px-5 md:grid-cols-[230px_minmax(0,1fr)]">
        <div className="space-y-2.5 pt-5 md:sticky md:top-15 md:h-[calc(100dvh-60px)] md:overflow-visible md:pt-7">
          <SearchBox language={language} labels={search} />
          <div className="md:hidden">
            <PageSelect
              label={nav.pages}
              current={path}
              sections={menu.map((section, index) => ({
                ...section,
                links:
                  index === 0
                    ? [{ ...overview, description: "" }, ...section.links]
                    : section.links,
              }))}
            />
          </div>
          <nav
            aria-label={nav.pages}
            className="hidden h-[calc(100%-54px)] overflow-y-auto pb-8 md:block"
          >
            {menu.map((section) => (
              <div key={section.title} className="mt-4">
                <p className="px-2.5 font-semibold text-[13px] text-muted-foreground">
                  {section.title}
                </p>
                <ul className="mt-1">
                  {section.links.map(({ href, label }) => (
                    <li key={href}>
                      <a
                        href={href}
                        aria-current={href === path ? "page" : undefined}
                        className={cn(
                          "block rounded px-2.5 py-1.5 text-[14.5px] leading-snug no-underline",
                          href === path
                            ? "bg-accent font-medium text-accent-foreground"
                            : "text-foreground hover:bg-muted",
                        )}
                      >
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <main id="content" className="min-w-0 pt-7 pb-16 md:pt-9">
          {children}
        </main>
      </div>
      <SiteFooter
        tagline={footer.tagline}
        license={footer.license}
        columns={[
          {
            title: footer.product,
            links: [
              { label: nav.home, href: webLink(language) },
              { label: nav.download, href: webLink(language, "/download") },
              { label: nav.changelog, href: webLink(language, "/changelog") },
            ],
          },
          {
            title: footer.community,
            links: [
              { label: footer.source, href: repository },
              { label: footer.issues, href: `${repository}/issues` },
            ],
          },
        ]}
      />
    </>
  );
}
