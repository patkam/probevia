import { CodeBlock, type Language, LinkButton } from "@probevia/ui";
import { useLocale, useTranslations } from "next-intl";
import { docsLink } from "../addresses";
import { commands, testBuildsPage } from "../commands";
import { showDate } from "../dates";
import { type FileKind, type Release, releasesPage } from "../releases";
import { type DownloadCard, DownloadCards } from "./download-cards";
import { PageFrame } from "./page-frame";

const link = "text-accent-foreground underline underline-offset-3";
const needNames = ["system", "browser"] as const;

export function DownloadPage({ release }: { release?: Release | undefined }) {
  const language = useLocale() as Language;
  const text = useTranslations("download");
  const copy = useTranslations("copy");

  const filesOf = (...kinds: FileKind[]) =>
    kinds.flatMap((kind) =>
      (release?.files ?? [])
        .filter((file) => file.kind === kind)
        .map((file) => ({
          label: text(`files.${kind}`),
          details: text("size", { size: (file.size / 1024 ** 2).toFixed(1) }),
          url: file.url,
          action: text("get"),
          actionLabel: text("getNamed", { name: text(`files.${kind}`) }),
          sha256: file.sha256,
        })),
    );
  const windowsFiles = filesOf("msi");
  const macFiles = filesOf("dmgArm", "dmgIntel");

  const cards: DownloadCard[] = [
    {
      system: "windows",
      title: text("windows"),
      needs: needNames.map((name) => text(`windowsNeeds.${name}`)),
      files: windowsFiles,
      help:
        windowsFiles.length > 0 ? (
          <p>{text("unsigned")}</p>
        ) : (
          <>
            <p>{text("noWindows")}</p>
            <LinkButton
              variant="outline"
              href={testBuildsPage}
              className="mt-3.5"
            >
              {text("tryBuild")}
            </LinkButton>
          </>
        ),
    },
    {
      system: "mac",
      title: text("mac"),
      needs: needNames.map((name) => text(`macNeeds.${name}`)),
      choose: macFiles.length > 1 ? text("chooseChip") : undefined,
      files: macFiles,
      help:
        macFiles.length > 0 ? (
          <p>{text("unsignedMac")}</p>
        ) : (
          <>
            <p>{text("noMac")}</p>
            <LinkButton variant="outline" href="#cli" className="mt-3.5">
              {text("macCli")}
            </LinkButton>
          </>
        ),
    },
  ];

  const command = (name: keyof typeof commands) => (
    <CodeBlock
      key={name}
      title={text(name)}
      code={commands[name]}
      copyLabel={copy("copy")}
      copiedLabel={copy("copied")}
    />
  );

  return (
    <PageFrame page="download">
      <div className="mx-auto max-w-300 px-5 pt-12 pb-18">
        <h1 className="text-[34px] md:text-[42px]">{text("title")}</h1>
        <p className="mt-3 max-w-[40em] text-[17px] text-muted-foreground">
          {text("lead")}
        </p>
        <p className="mt-3.5">
          {release ? (
            <>
              {text("latest", {
                version: release.version,
                date: showDate(release.date, language),
              })}{" "}
              <a href={`/${language}/changelog`} className={link}>
                {text("whatsNew")}
              </a>
            </>
          ) : (
            text("noRelease")
          )}
        </p>
        <DownloadCards cards={cards} yours={text("yours")} />
        <p className="mt-4.5">
          <a href={releasesPage} className={link}>
            {text("older")}
          </a>
        </p>

        <section id="cli" className="pt-14">
          <h2 className="text-[26px]">{text("devHeading")}</h2>
          <p className="mt-2 max-w-[44em] text-muted-foreground">
            {text("devLead")}
          </p>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {command("cliWindows")}
            {command("cliMac")}
          </div>
          <h3 className="mt-9 text-xl">{text("mcpHeading")}</h3>
          <p className="mt-2 max-w-[44em] text-muted-foreground">
            {text("mcpLead")}
          </p>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {command("mcpWindows")}
            {command("mcpMac")}
          </div>
        </section>

        <section className="pt-14">
          <h2 className="text-[26px]">{text("afterHeading")}</h2>
          <p className="mt-2 text-muted-foreground">{text("afterLead")}</p>
          <div className="mt-4.5 flex flex-wrap gap-2.5">
            <LinkButton href={docsLink(language, "quick-start")}>
              {text("quickStart")}
            </LinkButton>
            <LinkButton variant="outline" href={docsLink(language, "mcp")}>
              {text("mcpGuide")}
            </LinkButton>
          </div>
        </section>
      </div>
    </PageFrame>
  );
}
