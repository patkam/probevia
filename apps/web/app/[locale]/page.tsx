import { ReportBody, TitleBar } from "@probevia/ui/AppWindow";
import { HeroDemo } from "../../src/components/HeroDemo";
import { OsName } from "../../src/components/OsName";
import { Shell } from "../../src/components/Shell";
import { docsPath, pagePath } from "../../src/links";
import { messages } from "../../src/messages";
import { type LocaleParams, localeOf } from "../../src/params";

export default async function Home(props: LocaleParams) {
  const locale = await localeOf(props);
  const text = messages[locale].home;
  const download = pagePath(locale, "download");
  const snippets = [
    <pre key="qa" aria-hidden="true">
      {`Recorder ▸ 5 steps\nInspector ▸ ${text.inspectorCheck}`}
    </pre>,
    <pre key="dev">
      {"$ probevia run --tag smoke\n"}
      <span style={{ color: "var(--pass)" }}>✓</span>
      {` ${locale === "th" ? "ค้นหาสินค้า" : "Product search"}  3.4s`}
    </pre>,
    <pre key="ai">
      {`"probevia": {\n  "command": "probevia",\n  "args": ["mcp", "--project", "./shop"]\n}`}
    </pre>,
  ];
  return (
    <Shell locale={locale} page="home">
      <div className="wrap hero">
        <div>
          <h1>{text.h1}</h1>
          <p className="lead">{text.lead}</p>
          <div className="btns">
            <a className="btn pri" href={download}>
              {text.downloadFor} <OsName />
            </a>
            <a className="btn sec" href={docsPath(locale, "quick-start")}>
              {text.start}
            </a>
          </div>
          <p className="small" style={{ marginTop: 16 }}>
            {text.small}
          </p>
        </div>
        <HeroDemo locale={locale} />
      </div>
      <section className="band" id="ways">
        <div className="wrap">
          <h2>{text.waysTitle}</h2>
          <p className="sub">{text.waysLead}</p>
          <div className="three">
            {text.ways.map(([who, title, body], index) => (
              <div key={who}>
                <span className="who">{who}</span>
                <h3>{title}</h3>
                <p>{body}</p>
                {snippets[index]}
              </div>
            ))}
          </div>
        </div>
      </section>
      <section id="features">
        <div className="wrap">
          <h2>{text.failTitle}</h2>
          <p className="sub">{text.failLead}</p>
          <div className="split">
            <div className="win">
              <TitleBar />
              <div className="main">
                <ReportBody locale={locale} />
              </div>
            </div>
            <div className="flist">
              {text.features.map(([name, body]) => (
                <div key={name}>
                  <b>{name}</b>
                  <span>{body}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          <h2>{text.localTitle}</h2>
          <div className="local">
            {text.local.map(([title, body]) => (
              <div key={title}>
                <b>{title}</b>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section>
        <div className="wrap">
          <h2>{text.roadTitle}</h2>
          <div className="road">
            {text.road.map(([version, title, body], index) => (
              <div key={version} className={index === 0 ? "now" : undefined}>
                <span className="ver">{version}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <div className="cta">
        <div className="wrap">
          <div>
            <h2>{text.ctaTitle}</h2>
            <p>{text.ctaLead}</p>
          </div>
          <div className="btns">
            <a className="btn wbtn" href={download}>
              {text.downloadFor} <OsName />
            </a>
            <a
              className="btn obtn"
              style={{ border: "1px solid #9db6e6" }}
              href={docsPath(locale)}
            >
              Docs
            </a>
          </div>
        </div>
      </div>
    </Shell>
  );
}
