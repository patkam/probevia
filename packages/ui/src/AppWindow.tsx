import type { CSSProperties, ReactNode } from "react";
import { type AppText, appText, type StepText } from "./app-text";
import type { Locale } from "./locale";

export function TitleBar({ title = "Probevia" }: { title?: string }) {
  return (
    <div className="tb">
      <i />
      <i />
      <i />
      <b>{title}</b>
    </div>
  );
}

export function SideBar({ text, on }: { text: AppText; on: string }) {
  return (
    <div className="side" aria-hidden="true">
      <span className="pj">{text.project}</span>
      {text.nav.map((name) => (
        <span key={name} className={name === on ? "on" : undefined}>
          {name}
        </span>
      ))}
    </div>
  );
}

export type StepState = "" | "ok" | "now" | "new";

export function StepRow({
  step,
  index,
  state = "",
  style,
}: {
  step: StepText;
  index: number;
  state?: StepState;
  style?: CSSProperties;
}) {
  return (
    <div className={state ? `st ${state}` : "st"} style={style}>
      <span className="n">{index + 1}</span>
      <span className="ic" />
      <span>
        {step[0]} <b>{step[1]}</b>
      </span>
      <span className="v" />
    </div>
  );
}

export function StepList({
  steps,
  state = "",
  selected,
}: {
  steps: readonly StepText[];
  state?: StepState;
  selected?: number;
}) {
  return (
    <div className="steps" style={{ minHeight: 0 }}>
      {steps.map((step, index) => (
        <StepRow
          key={`${step[0]}-${step[1]}`}
          step={step}
          index={index}
          state={state}
          style={
            index === selected ? { background: "var(--blue-soft)" } : undefined
          }
        />
      ))}
    </div>
  );
}

export function Chip({
  kind,
  children,
}: {
  kind?: "rec" | "ok" | "run" | "fail";
  children: ReactNode;
}) {
  if (kind === "fail") {
    return (
      <span
        className="chip"
        style={{ color: "var(--fail)", borderColor: "currentColor" }}
      >
        <span className="dot" />
        {children}
      </span>
    );
  }
  return (
    <span className={kind ? `chip ${kind}` : "chip"}>
      {kind ? <span className="dot" /> : null}
      {children}
    </span>
  );
}

export function ReportBody({ locale }: { locale: Locale }) {
  const report = appText[locale].report;
  return (
    <>
      <div className="mh">
        <h4>{report.title}</h4>
        <Chip kind="fail">{report.failed}</Chip>
      </div>
      <div className="err">
        <b>{report.error}</b> {report.errorText}
      </div>
      <div className="tl" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span className="f" />
      </div>
      <div className="tabs" aria-hidden="true">
        {report.tabs.map((tab, index) => (
          <span key={tab} className={index === 2 ? "on" : undefined}>
            {tab}
          </span>
        ))}
      </div>
      <div className="rep">
        <div className="net">
          <div>
            <b>GET</b>
            <b>200</b>
            <span>/</span>
          </div>
          <div>
            <b>GET</b>
            <b>200</b>
            <span>/assets/app.js</span>
          </div>
          <div className="bad">
            <b>GET</b>
            <b>500</b>
            <span>{report.api}</span>
          </div>
        </div>
        <div className="page">
          <span className="u">shop.example.com</span>
          <div className="sea">
            <span>{report.keyword}</span>
            <em>{report.search}</em>
          </div>
          <div className="empty hl">{report.none}</div>
        </div>
      </div>
    </>
  );
}
