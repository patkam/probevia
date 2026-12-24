import type { SiteLink } from "./site-header";

export interface FooterColumn {
  title: string;
  links: readonly SiteLink[];
}

interface SiteFooterProps {
  tagline: string;
  license: string;
  columns: readonly FooterColumn[];
}

export function SiteFooter({ tagline, license, columns }: SiteFooterProps) {
  return (
    <footer className="border-border border-t pt-9 pb-12 text-[14.5px] text-muted-foreground">
      <div className="mx-auto flex max-w-300 flex-wrap justify-between gap-x-10 gap-y-8 px-5">
        <div className="max-w-[22em]">
          <p className="font-semibold text-foreground">Probevia</p>
          <p className="mt-1">{tagline}</p>
          <p className="mt-2.5">{license}</p>
        </div>
        <div className="flex flex-wrap gap-x-10 gap-y-6">
          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <p className="font-semibold text-foreground">{column.title}</p>
              <ul>
                {column.links.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      className="inline-block py-1 hover:text-foreground"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
    </footer>
  );
}
