import { CodeBlock } from "@probevia/ui/CodeBlock";
import { releasesUrl } from "@probevia/ui/lib/site";
import type { Metadata } from "next";
import { DownloadCards } from "../../../src/components/DownloadCards";
import { Shell } from "../../../src/components/Shell";
import { releaseFeed } from "../../../src/feed";
import { docsPath, pagePath } from "../../../src/links";
import { messages } from "../../../src/messages";
import { type LocaleParams, localeOf } from "../../../src/params";
import {
  formatDate,
  latestRelease,
  pickDownloads,
} from "../../../src/releases";

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeOf(props);
  return { title: `${messages[locale].download.title}` };
}

export default async function DownloadPage(props: LocaleParams) {
  const locale = await localeOf(props);
  const all = messages[locale];
  const text = all.download;
  const feed = await releaseFeed();
  const latest = latestRelease(feed.releases);
  return (
    <Shell locale={locale} page="download">
      <div className="wrap">
        <div className="ph">
          <h1>{text.title}</h1>
          <p className="sub">{text.lead}</p>
          {latest ? (
            <p style={{ marginTop: 14 }}>
              {text.latest} <b>v{latest.version}</b>, {text.released}{" "}
              {formatDate(latest.date, locale)}.{" "}
              <a href={pagePath(locale, "changelog")}>{text.notes}</a>{" "}
              {feed.sample ? (
                <span className="sample">{all.sample}</span>
              ) : null}
            </p>
          ) : (
            <p style={{ marginTop: 14 }}>
              <a href={releasesUrl}>{text.none}</a>
            </p>
          )}
          {feed.sample ? <p className="note">{all.sampleNote}</p> : null}
        </div>
        <DownloadCards
          downloads={pickDownloads(latest?.assets ?? [])}
          text={text}
          locale={locale}
        />
        <p className="note">
          <a href={releasesUrl}>{text.older}</a>
        </p>
        <section style={{ padding: "48px 0 24px" }}>
          <h2 style={{ fontSize: 26 }}>{text.devTitle}</h2>
          <p className="sub" style={{ fontSize: 16 }}>
            {text.devLead}
          </p>
          <div className="devrow">
            <div>
              <h3 style={{ fontSize: 17, marginBottom: 8 }}>{text.cli}</h3>
              <CodeBlock code="npm install -g probevia" locale={locale} />
            </div>
            <div>
              <h3 style={{ fontSize: 17, marginBottom: 8 }}>{text.mcp}</h3>
              <CodeBlock code="npx -y probevia mcp" locale={locale} />
            </div>
          </div>
        </section>
        <section style={{ padding: "24px 0 72px" }}>
          <h2 style={{ fontSize: 26 }}>{text.afterTitle}</h2>
          <p className="sub" style={{ fontSize: 16 }}>
            {text.afterLead}
          </p>
          <div className="btns" style={{ marginTop: 18 }}>
            <a className="btn pri" href={docsPath(locale, "quick-start")}>
              Quick start
            </a>
            <a className="btn sec" href={docsPath(locale, "mcp")}>
              MCP
            </a>
          </div>
        </section>
      </div>
    </Shell>
  );
}
