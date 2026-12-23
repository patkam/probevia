import type { FlowSummary } from "@probevia/protocol";
import type { Scalar, Step, StepOf } from "@probevia/schema";
import { Check, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useProjectQuery } from "../../app/engine.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { classNames } from "../../components/ui/class-names.js";
import { StepText } from "../tests/step-text.js";
import { TextField } from "./fields.js";
import { usableFlows } from "./flow-calls.js";

export function ReadOnlySteps({
  label,
  steps,
}: {
  label: string;
  steps: readonly Step[];
}) {
  return (
    <ol
      aria-label={label}
      className="select-text rounded border border-line bg-canvas py-1 text-soft text-xs"
    >
      {steps.map((step, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the list is read-only
        <li key={index} className="flex gap-2 px-2 py-0.5">
          <span className="text-muted">{`${index + 1}.`}</span>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <StepText step={step} />
          </span>
        </li>
      ))}
    </ol>
  );
}

function FlowValues({
  flow,
  step,
  onChange,
}: {
  flow: FlowSummary;
  step: StepOf<"use">;
  onChange(step: Step): void;
}) {
  const { t } = useTranslation("editor");
  const given = step.with ?? {};
  const change = (name: string, value: string) => {
    const { [name]: _former, ...others } = given;
    const values: Record<string, Scalar> =
      value === "" ? others : { ...given, [name]: value };
    const { with: _with, ...plain } = step;
    onChange(
      Object.keys(values).length > 0 ? { ...plain, with: values } : plain,
    );
  };
  const unknown = flow.readable
    ? Object.keys(given).filter((name) => !Object.hasOwn(flow.params, name))
    : [];
  return (
    <>
      {Object.entries(flow.params).map(([name, preset]) => (
        <TextField
          key={name}
          label={name}
          value={String(given[name] ?? "")}
          required={preset === null}
          placeholder={preset === null ? undefined : String(preset)}
          onChange={(value) => change(name, value)}
        />
      ))}
      {unknown.map((name) => (
        <Button key={name} size="small" onClick={() => change(name, "")}>
          <X size={12} aria-hidden />
          {t("removeValue", { name })}
        </Button>
      ))}
    </>
  );
}

function FlowChoice({
  flow,
  chosen,
  onChoose,
}: {
  flow: FlowSummary;
  chosen: boolean;
  onChoose(): void;
}) {
  const { t } = useTranslation("flows");
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      className={classNames(
        "flex items-center gap-2 border-hairline border-b px-2.5 py-1.5 text-left last:border-b-0",
        chosen ? "bg-accent-soft" : "bg-white hover:bg-[#f0f1f3]",
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium [overflow-wrap:anywhere]">
          {flow.name}
        </span>
        <span className="text-muted text-xs">
          {flow.readable
            ? `${t("steps", { count: flow.steps.length })} · ${t("usedIn", { count: flow.tests.length })}`
            : t("unreadable")}
        </span>
      </span>
      {chosen && <Check size={14} aria-hidden className="shrink-0" />}
    </button>
  );
}

export function UseFields({
  path,
  file,
  step,
  onChange,
}: {
  path: string;
  file: string;
  step: StepOf<"use">;
  onChange(step: Step): void;
}) {
  const { t } = useTranslation("editor");
  const { go } = useNavigation();
  const { data } = useProjectQuery("flows.list", { path });
  if (!data) return null;
  const flows = usableFlows(data, file);
  const chosen = data.find(({ flow }) => flow === step.use);
  if (flows.length === 0 && !chosen) {
    return (
      <div className="flex flex-col items-start gap-2 text-muted">
        <p>{t("noFlows")}</p>
        <Button size="small" onClick={() => go({ name: "reusableSteps" })}>
          {t("openFlows")}
        </Button>
      </div>
    );
  }
  const choose = (use: string) => {
    if (use === step.use) return;
    const { with: _with, ...plain } = step;
    onChange({ ...plain, use });
  };
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <span aria-hidden className="text-soft">
          {t("flow")}
        </span>
        <fieldset
          aria-label={t("flow")}
          className="flex max-h-60 flex-col overflow-y-auto rounded border border-control"
        >
          {flows.map((flow) => (
            <FlowChoice
              key={flow.flow}
              flow={flow}
              chosen={flow === chosen}
              onChoose={() => choose(flow.flow)}
            />
          ))}
        </fieldset>
      </div>
      {chosen && (
        <>
          <FlowValues flow={chosen} step={step} onChange={onChange} />
          <div className="flex flex-col items-start gap-1.5">
            <span className="text-muted text-xs">{t("innerSteps")}</span>
            <div className="w-full">
              <ReadOnlySteps label={chosen.name} steps={chosen.steps} />
            </div>
            <Button
              size="small"
              onClick={() => go({ name: "reusableSteps", file: chosen.file })}
            >
              {t("openFlow")}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
