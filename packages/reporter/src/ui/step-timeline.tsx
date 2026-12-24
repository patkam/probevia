import type { StepReport } from "@probevia/schema";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatTime, formatVideoTime } from "./format.js";
import { useReportSource } from "./report-files.js";
import { StatusIcon } from "./status-icon.js";
import { buildSections, type StepGroup, type StepNode } from "./step-tree.js";

interface Selection {
  selected: number;
  onSelect(index: number): void;
}

interface StepsView extends Selection {
  videoTimes: boolean;
}

interface StepTimelineProps extends StepsView {
  steps: readonly StepReport[];
}

function Duration({ ms }: { ms: number }) {
  return (
    <span className="shrink-0 font-mono text-xs leading-5 text-muted">
      {formatTime(ms)}
    </span>
  );
}

function StepTime({
  step,
  videoTimes,
}: {
  step: StepReport;
  videoTimes: boolean;
}) {
  if (step.status === "skipped") return null;
  if (!videoTimes || step.videoTimeMs === undefined) {
    return <Duration ms={step.durationMs} />;
  }
  return (
    <span className="shrink-0 font-mono text-xs leading-5 text-muted">
      {formatVideoTime(step.videoTimeMs)}
    </span>
  );
}

function GroupItem({ group, ...selection }: { group: StepGroup } & StepsView) {
  const { t } = useTranslation("report");
  const { call, first, last, status, durationMs, children } = group;
  const [open, setOpen] = useState(
    () => selection.selected >= first && selection.selected <= last,
  );
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-canvas"
      >
        <StatusIcon status={status} />
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="font-semibold">use {call.flow}</span>{" "}
          <span className="text-muted">
            {call.name} · {t("stepCount", { count: last - first + 1 })}
          </span>
        </span>
        {status !== "skipped" && <Duration ms={durationMs} />}
        <ChevronRight
          size={16}
          aria-hidden
          className={`mt-0.5 shrink-0 text-muted ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open && (
        <ol className="ml-4 border-l border-line pl-1">
          <Nodes nodes={children} {...selection} />
        </ol>
      )}
    </li>
  );
}

function Nodes({ nodes, ...selection }: { nodes: StepNode[] } & StepsView) {
  const { stepText } = useReportSource();
  return nodes.map((node) => {
    if (node.kind === "group") {
      return <GroupItem key={node.key} group={node} {...selection} />;
    }
    const { index, step } = node;
    return (
      <li key={index}>
        <button
          type="button"
          aria-current={index === selection.selected ? "step" : undefined}
          onClick={() => selection.onSelect(index)}
          className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-canvas aria-[current=step]:bg-accent-wash"
        >
          <StatusIcon status={step.status} />
          <span
            className={`min-w-0 flex-1 wrap-anywhere ${step.status === "skipped" ? "text-muted" : ""}`}
          >
            {index + 1}. {stepText(step)}
          </span>
          <StepTime step={step} videoTimes={selection.videoTimes} />
        </button>
      </li>
    );
  });
}

function Heading({ children }: { children: string }) {
  return <h3 className="mb-1 px-2 text-[13px] font-semibold">{children}</h3>;
}

export function StepTimeline({ steps, ...selection }: StepTimelineProps) {
  const { t } = useTranslation("report");
  const sections = useMemo(() => buildSections(steps), [steps]);
  return (
    <section className="rounded border border-line bg-surface p-3">
      {steps.length === 0 && (
        <>
          <Heading>{t("steps")}</Heading>
          <p className="px-2 text-[13px] text-muted">{t("noSteps")}</p>
        </>
      )}
      {sections.map(({ phase, first, nodes }) => (
        <div key={first} className="not-first:mt-3">
          <Heading>{t(phase ? `phase.${phase}` : "steps")}</Heading>
          <ol>
            <Nodes nodes={nodes} {...selection} />
          </ol>
        </div>
      ))}
    </section>
  );
}
