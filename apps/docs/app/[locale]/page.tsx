import { DocsShell } from "../../src/components/DocsShell";
import { docPath, webPath } from "../../src/links";
import { docPages, type Section } from "../../src/pages";
import { type LocaleParams, localeOf } from "../../src/params";
import { docsText } from "../../src/text";

export default async function DocsHome(props: LocaleParams) {
  const locale = await localeOf(props);
  const text = docsText[locale];
  const group = (section: Section) =>
    docPages
      .filter((page) => page.section === section)
      .map((page) => (
        <a key={page.id} href={docPath(locale, page.id)}>
          {page.title[locale]}
          <span>{page.summary[locale]}</span>
        </a>
      ));
  return (
    <DocsShell locale={locale}>
      <article>
        <h1>{text.title}</h1>
        <p className="dlead">{text.lead}</p>
        <div className="dhome">
          <div>
            <h2>{text.qa}</h2>
            <p className="small">{text.qaNote}</p>
            {group("qa")}
          </div>
          <div className="dev">
            <h2>{text.dev}</h2>
            <p className="small">{text.devNote}</p>
            {group("dev")}
          </div>
        </div>
        <a className="back" href={webPath(locale, "home")}>
          {text.back}
        </a>
      </article>
    </DocsShell>
  );
}
