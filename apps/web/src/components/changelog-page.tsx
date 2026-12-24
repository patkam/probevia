import { type Language, LinkButton } from "@probevia/ui";
import { useLocale, useTranslations } from "next-intl";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { showDate } from "../dates";
import { type Release, repository } from "../releases";
import { PageFrame } from "./page-frame";

export function ChangelogPage({ releases }: { releases: readonly Release[] }) {
  const language = useLocale() as Language;
  const text = useTranslations("changelog");
  return (
    <PageFrame page="changelog">
      <div className="mx-auto max-w-300 px-5 pt-12 pb-18">
        <h1 className="text-[34px] md:text-[42px]">{text("title")}</h1>
        <p className="mt-3 text-[17px] text-muted-foreground">{text("lead")}</p>
        {releases.length === 0 ? (
          <section className="mt-9 max-w-[44em] rounded-md border border-border p-6">
            <h2 className="text-xl">{text("none")}</h2>
            <p className="mt-2 text-muted-foreground">{text("noneHelp")}</p>
            <LinkButton
              variant="outline"
              href={`${repository}/commits/main`}
              className="mt-4.5"
            >
              {text("commits")}
            </LinkButton>
          </section>
        ) : null}
        {releases.map((release, index) => (
          <article
            key={release.version}
            className="mt-8 grid gap-x-7 gap-y-3 border-border border-t pt-8 md:grid-cols-[190px_minmax(0,1fr)]"
          >
            <header>
              <h2 className="text-[26px]">{`v${release.version}`}</h2>
              <time
                dateTime={release.date}
                className="block text-muted-foreground text-sm"
              >
                {showDate(release.date, language)}
              </time>
              {index === 0 ? (
                <span className="mt-2 inline-block rounded-[3px] border border-current px-2 font-medium text-passed text-xs leading-5">
                  {text("newest")}
                </span>
              ) : null}
            </header>
            <div className="min-w-0">
              <div className="notes">
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  components={{ h1: "h3", h2: "h3", h3: "h4" }}
                >
                  {release.notes[language]}
                </Markdown>
              </div>
              <a
                href={release.url}
                className="mt-4 inline-block text-accent-foreground underline underline-offset-3"
              >
                {text("onGithub")}
              </a>
            </div>
          </article>
        ))}
      </div>
    </PageFrame>
  );
}
