import { type Language, LinkButton } from "@probevia/ui";
import { useLocale, useTranslations } from "next-intl";
import { docsLink } from "../addresses";
import { DownloadButton } from "./download-button";
import { PageFrame } from "./page-frame";
import { RecorderDemo } from "./recorder-demo";
import { Section } from "./section";

const ways = [
  { name: "app", example: "wayApp", page: "quick-start" },
  { name: "cli", example: "wayCli", page: "cli" },
  { name: "mcp", example: "wayMcp", page: "mcp" },
] as const;
const features = [
  "recorder",
  "inspector",
  "reuse",
  "pools",
  "network",
  "dashboard",
] as const;
const localReasons = ["machine", "browser", "files", "account"] as const;
const versions = ["v1", "v2", "v3"] as const;

export function HomePage() {
  const language = useLocale() as Language;
  const text = useTranslations("home");
  return (
    <PageFrame page="home">
      <div className="mx-auto grid max-w-300 items-center gap-10 px-5 pt-10 pb-16 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:gap-12 lg:pt-16">
        <div>
          <h1 className="text-[34px] sm:text-[44px]">{text("heading")}</h1>
          <p className="mt-5 max-w-[34em] text-[18px] text-muted-foreground">
            {text("lead")}
          </p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            <DownloadButton />
            <LinkButton
              variant="outline"
              href={docsLink(language, "quick-start")}
            >
              {text("start")}
            </LinkButton>
          </div>
          <p className="mt-4 text-muted-foreground text-sm">{text("note")}</p>
        </div>
        <RecorderDemo />
      </div>

      <Section band heading={text("waysHeading")} lead={text("waysLead")}>
        <div className="mt-10 grid gap-8 lg:grid-cols-3">
          {ways.map(({ name, example, page }) => (
            <div key={name} className="flex min-w-0 flex-col gap-2.5">
              <p className="font-medium text-accent-foreground text-sm">
                {text(`ways.${name}.who`)}
              </p>
              <h3 className="text-xl">{text(`ways.${name}.title`)}</h3>
              <p className="flex-1 text-muted-foreground">
                {text(`ways.${name}.text`)}
              </p>
              <p className="whitespace-pre-wrap rounded border border-border bg-code px-4 py-3 font-mono text-[13.5px]">
                {text(example)}
              </p>
              <a
                href={docsLink(language, page)}
                className="py-1 font-medium text-accent-foreground underline underline-offset-3"
              >
                {text(`ways.${name}.link`)}
              </a>
            </div>
          ))}
        </div>
      </Section>

      <Section heading={text("videoHeading")} lead={text("videoLead")}>
        <video
          controls
          muted
          playsInline
          preload="none"
          width={1600}
          height={860}
          poster={`/screens/video-${language}.webp`}
          src={`/screens/record-and-run-${language}.mp4`}
          aria-label={text("videoLabel")}
          className="mt-9 h-auto w-full rounded border border-border bg-muted"
        />
      </Section>

      <Section band heading={text("failHeading")} lead={text("failLead")}>
        <div className="mt-10 grid items-start gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,.7fr)]">
          <a href={`/screens/result-${language}.webp`}>
            <img
              src={`/screens/result-${language}.webp`}
              alt={text("failImage")}
              width={1200}
              height={860}
              loading="lazy"
              className="h-auto w-full rounded border border-border"
            />
          </a>
          <dl>
            {features.map((name) => (
              <div
                key={name}
                className="border-border border-b py-3.5 first:pt-0"
              >
                <dt className="font-semibold">
                  {text(`features.${name}.title`)}
                </dt>
                <dd className="text-[15.5px] text-muted-foreground">
                  {text(`features.${name}.text`)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      <Section heading={text("localHeading")}>
        <dl className="mt-9 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
          {localReasons.map((name) => (
            <div key={name}>
              <dt className="font-semibold text-[17px]">
                {text(`local.${name}.title`)}
              </dt>
              <dd className="mt-1.5 text-[15.5px] text-muted-foreground">
                {text(`local.${name}.text`)}
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section band heading={text("roadHeading")}>
        <ol className="mt-10 grid gap-7 md:grid-cols-3 md:gap-0">
          {versions.map((name) => (
            <li
              key={name}
              className="relative border-border border-l-3 pl-5 first:border-primary md:border-t-3 md:border-l-0 md:pt-5 md:pr-6 md:pl-0"
            >
              <span
                aria-hidden="true"
                className={`-left-[9px] absolute top-1 size-3.75 rounded-full border-3 md:-top-[9px] md:left-0 ${name === "v1" ? "border-primary bg-primary" : "border-border bg-background"}`}
              />
              <p className="font-semibold text-[15px] text-muted-foreground">
                {text(`road.${name}.when`)}
              </p>
              <h3 className="mt-1 text-xl">{text(`road.${name}.title`)}</h3>
              <p className="mt-2 text-[15.5px] text-muted-foreground">
                {text(`road.${name}.text`)}
              </p>
            </li>
          ))}
        </ol>
      </Section>

      <section className="bg-primary py-14 text-primary-foreground">
        <div className="mx-auto flex max-w-300 flex-wrap items-center justify-between gap-8 px-5">
          <div>
            <h2 className="text-[28px] md:text-4xl">{text("endHeading")}</h2>
            <p className="mt-2.5 text-[17px]">{text("endLead")}</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <DownloadButton variant="inverted" />
            <LinkButton variant="invertedOutline" href={docsLink(language)}>
              {text("docs")}
            </LinkButton>
          </div>
        </div>
      </section>
    </PageFrame>
  );
}
