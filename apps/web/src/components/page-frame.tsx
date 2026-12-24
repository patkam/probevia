import { type Language, SiteFooter, SiteHeader } from "@probevia/ui";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { docsLink } from "../addresses";
import { menuLinks, type PageName } from "../navigation";
import { releasesPage, repository } from "../releases";

interface PageFrameProps {
  page: PageName;
  children: ReactNode;
}

export function PageFrame({ page, children }: PageFrameProps) {
  const language = useLocale() as Language;
  const nav = useTranslations("nav");
  const footer = useTranslations("footer");
  const theme = useTranslations("theme");
  const path = page === "home" ? `/${language}` : `/${language}/${page}`;
  return (
    <>
      <SiteHeader
        home={`/${language}`}
        links={menuLinks(language, page, (name) => nav(name))}
        language={language}
        path={path}
        labels={{
          menu: nav("menu"),
          language: nav("language"),
          home: nav("homeLabel"),
          skip: nav("skip"),
        }}
        themeLabels={{
          label: theme("label"),
          system: theme("system"),
          light: theme("light"),
          dark: theme("dark"),
        }}
      >
        <a
          href={repository}
          className="hidden rounded px-3 py-2 text-[15px] text-foreground no-underline hover:bg-muted sm:block"
        >
          GitHub
        </a>
      </SiteHeader>
      <main id="content">{children}</main>
      <SiteFooter
        tagline={footer("tagline")}
        license={footer("license")}
        columns={[
          {
            title: footer("product"),
            links: [
              { label: nav("download"), href: `/${language}/download` },
              { label: nav("changelog"), href: `/${language}/changelog` },
            ],
          },
          {
            title: footer("learn"),
            links: [
              {
                label: footer("quickStart"),
                href: docsLink(language, "quick-start"),
              },
              { label: footer("cli"), href: docsLink(language, "cli") },
              { label: footer("mcp"), href: docsLink(language, "mcp") },
            ],
          },
          {
            title: footer("community"),
            links: [
              { label: footer("source"), href: repository },
              { label: footer("issues"), href: `${repository}/issues` },
              { label: footer("allReleases"), href: releasesPage },
            ],
          },
        ]}
      />
    </>
  );
}
