import { releasesUrl } from "@probevia/ui/lib/site";
import type { Metadata } from "next";
import { Markdown } from "../../../src/components/Markdown";
import { Shell } from "../../../src/components/Shell";
import { releaseFeed } from "../../../src/feed";
import { messages } from "../../../src/messages";
import { type LocaleParams, localeOf } from "../../../src/params";
import { formatDate } from "../../../src/releases";

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeOf(props);
  return { title: `Probevia ${messages[locale].changelog.title}` };
}

export default async function ChangelogPage(props: LocaleParams) {
  const locale = await localeOf(props);
  const all = messages[locale];
  const text = all.changelog;
  const { releases, sample } = await releaseFeed();
  return (
    <Shell locale={locale} page="changelog">
      <div className="wrap">
        <div className="ph">
          <h1>{text.title}</h1>
          <p className="sub">{text.lead}</p>
          {sample ? <p className="note">{all.sampleNote}</p> : null}
        </div>
        {releases.length === 0 ? (
          <p className="rel">
            <a href={releasesUrl}>{text.none}</a>
          </p>
        ) : (
          releases.map((release, index) => (
            <div className="rel" key={release.version}>
              <div>
                <h2>v{release.version}</h2>
                <div className="d">{formatDate(release.date, locale)}</div>
                {index === 0 ? <span className="lt">{text.latest}</span> : null}
                {release.preview ? (
                  <span className="lt" style={{ color: "var(--blue-t)" }}>
                    {text.preview}
                  </span>
                ) : null}
                {sample ? (
                  <div style={{ marginTop: 8 }}>
                    <span className="sample">{all.sample}</span>
                  </div>
                ) : (
                  <a className="small" href={release.url}>
                    {text.onGitHub}
                  </a>
                )}
              </div>
              <Markdown source={release.notes[locale]} />
            </div>
          ))
        )}
        <div style={{ height: 48 }} />
      </div>
    </Shell>
  );
}
