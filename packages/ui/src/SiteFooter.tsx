import type { Locale } from "./locale";
import { discussionsUrl, githubUrl, issuesUrl, repoFileUrl } from "./site";
import { chromeText } from "./text";

export type SiteFooterProps = {
  locale: Locale;
  links: {
    download: string;
    changelog: string;
    quickStart: string;
    cli: string;
    mcp: string;
  };
};

export function SiteFooter({ locale, links }: SiteFooterProps) {
  const text = chromeText[locale];
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div>
          <b>Probevia</b>
          <p style={{ marginTop: 4, maxWidth: "22em" }}>{text.foot.tag}</p>
          <p style={{ marginTop: 10 }}>
            <a href={repoFileUrl("LICENSE")}>{text.foot.license}</a>
          </p>
        </div>
        <div className="cols">
          <div>
            <b>{text.foot.product}</b>
            <a href={links.download}>{text.nav.download}</a>
            <a href={links.changelog}>{text.nav.changelog}</a>
          </div>
          <div>
            <b>{text.foot.learn}</b>
            <a href={links.quickStart}>Quick start</a>
            <a href={links.cli}>CLI</a>
            <a href={links.mcp}>MCP</a>
          </div>
          <div>
            <b>{text.foot.community}</b>
            <a href={githubUrl}>GitHub</a>
            <a href={issuesUrl}>{text.foot.issues}</a>
            <a href={discussionsUrl}>{text.foot.discussions}</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
