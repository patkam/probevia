import type { CSSProperties, ReactNode } from "react";
import { Chip, ReportBody, SideBar, StepList, TitleBar } from "./AppWindow";
import { type AppText, appText } from "./app-text";
import type { Locale } from "./locale";

export const figureKinds = [
  "project",
  "record",
  "steps",
  "check",
  "run",
  "data",
  "reuse",
  "report",
] as const;

export type FigureKind = (typeof figureKinds)[number];

const field: CSSProperties = {
  border: "1px solid var(--line)",
  borderRadius: 3,
  padding: "4px 8px",
};

function Window({
  text,
  on,
  caption,
  children,
}: {
  text: AppText;
  on: string;
  caption: string;
  children: ReactNode;
}) {
  return (
    <figure className="fig">
      <div className="win" role="img" aria-label={caption}>
        <TitleBar />
        <div className="wb">
          <SideBar text={text} on={on} />
          <div className="main">{children}</div>
        </div>
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export function AppFigure({
  kind,
  locale,
}: {
  kind: FigureKind;
  locale: Locale;
}) {
  const text = appText[locale];
  const f = text.figures;
  const steps = text.steps;
  switch (kind) {
    case "project":
      return (
        <Window text={text} on="Tests" caption={f.projectCaption}>
          <div className="mh">
            <h4>{f.newProject}</h4>
          </div>
          <div style={{ display: "grid", gap: 8, maxWidth: 360 }}>
            {[
              [f.name, text.project],
              ["URL", "https://shop.example.com"],
              ["Browser", "Chrome"],
            ].map(([label, value]) => (
              <div key={label}>
                <div style={{ color: "var(--mut)", fontSize: 12 }}>{label}</div>
                <div style={field}>{value}</div>
              </div>
            ))}
            <div>
              <span
                className="chip"
                style={{
                  background: "var(--blue)",
                  color: "#fff",
                  borderColor: "var(--blue)",
                }}
              >
                {f.createProject}
              </span>
            </div>
          </div>
        </Window>
      );
    case "record":
      return (
        <Window text={text} on="Tests" caption={f.recordCaption}>
          <div className="mh">
            <h4>{text.test}</h4>
            <Chip kind="rec">{text.recording}</Chip>
          </div>
          <StepList steps={steps.slice(0, 4)} />
        </Window>
      );
    case "steps":
      return (
        <Window text={text} on="Tests" caption={f.stepsCaption}>
          <div className="mh">
            <h4>{text.test}</h4>
            <Chip>{f.editSteps}</Chip>
          </div>
          <StepList steps={steps} selected={2} />
          <div
            style={{
              border: "1px solid var(--line)",
              borderRadius: 4,
              padding: "8px 10px",
            }}
          >
            <div style={{ color: "var(--mut)", fontSize: 12 }}>
              {f.textToType}
            </div>
            <div style={{ ...field, borderColor: "var(--blue-t)" }}>
              {"${keyword}"}
            </div>
          </div>
        </Window>
      );
    case "check":
      return (
        <Window text={text} on="Tests" caption={f.checkCaption}>
          <div className="page">
            <span className="u">shop.example.com/search?q=…</span>
            <div className="hl" style={{ fontWeight: 600, padding: "2px 4px" }}>
              {f.results}
            </div>
            <div
              style={{
                border: "1px solid var(--line)",
                borderRadius: 4,
                padding: "6px 8px",
                alignSelf: "flex-start",
                background: "var(--win)",
                fontSize: 12,
                boxShadow: "0 6px 14px -8px rgba(0,0,0,.4)",
              }}
            >
              {f.checkMenu.map((item) => (
                <div key={item}>{item}</div>
              ))}
            </div>
          </div>
        </Window>
      );
    case "run":
      return (
        <Window text={text} on="Runs" caption={f.runCaption}>
          <div className="mh">
            <h4>{text.test}</h4>
            <Chip kind="ok">{text.passed}</Chip>
          </div>
          <StepList steps={steps} state="ok" />
          <div className="v" style={{ color: "var(--pass)" }}>
            {text.done}
          </div>
        </Window>
      );
    case "data":
      return (
        <Window text={text} on="Tests" caption={f.dataCaption}>
          <div className="mh">
            <h4>keywords.csv</h4>
            <Chip>{`3 ${f.rows}`}</Chip>
          </div>
          <table style={{ margin: 0, fontSize: 12 }}>
            <thead>
              <tr>
                <th>keyword</th>
                <th>expected</th>
              </tr>
            </thead>
            <tbody>
              {f.keywords.map(([keyword, count]) => (
                <tr key={keyword}>
                  <td>{keyword}</td>
                  <td>{count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Window>
      );
    case "reuse":
      return (
        <Window text={text} on="Reusable steps" caption={f.reuseCaption}>
          <div className="mh">
            <h4>{f.login}</h4>
            <Chip>{f.usedIn}</Chip>
          </div>
          <StepList steps={f.reuseSteps} />
        </Window>
      );
    case "report":
      return (
        <Window text={text} on="Runs" caption={f.reportCaption}>
          <ReportBody locale={locale} />
        </Window>
      );
  }
}
