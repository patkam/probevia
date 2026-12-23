import type { OpenedTest } from "@probevia/protocol";
import {
  describeLocator,
  type Locator,
  type SimpleLocator,
  type Step,
  type StepReport,
  stepNameOf,
  stepSchema,
  type TestReport,
} from "@probevia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { phases } from "../../app/draft-model.js";
import { useUnsavedTests } from "../../app/drafts.js";
import {
  useCall,
  useProjectQuery,
  useRefreshProject,
} from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { kindOf, locatorOf, withLocator } from "../editor/step-kinds.js";
import {
  joinLocators,
  locatorsIn,
  locatorText,
  searchedValue,
  wayOf,
} from "../inspector/locator-text.js";
import { StepText } from "../tests/step-text.js";

type OpenedYaml = Extract<OpenedTest, { written: "yaml" }>;

interface UsedSpare {
  number: number;
  report: StepReport;
  step: Step;
  spare: SimpleLocator;
}

function usedSpares({ steps }: TestReport): UsedSpare[] {
  return steps.flatMap((report, index) => {
    if (report.usedFallback === undefined) return [];
    const { data: step } = stepSchema.safeParse(report.step);
    const spare = (step && locatorOf(step))?.fallback?.find(
      (item) => describeLocator(item) === report.usedFallback,
    );
    return step && spare ? [{ number: index + 1, report, step, spare }] : [];
  });
}

const isWrittenAs = (ran: SimpleLocator, written: SimpleLocator) =>
  wayOf(ran) === wayOf(written) &&
  (describeLocator(written).includes("${") ||
    (searchedValue(ran) === searchedValue(written) &&
      describeLocator(ran) === describeLocator(written)));

type Swap =
  | { state: "possible"; line: number; step: Step }
  | { state: "done" | "changed" | "inFlow" | "needsOther" };

function swapFor({ report, step, spare }: UsedSpare, opened: OpenedYaml): Swap {
  if (report.file !== undefined) return { state: "inFlow" };
  const { line } = report;
  const written = opened.steps.find((item) => item.line === line)?.step;
  const locator = written && locatorOf(written);
  if (!locator || stepNameOf(written) !== stepNameOf(step)) {
    return { state: "changed" };
  }
  const [main, ...spares] = locatorsIn(locator);
  if (isWrittenAs(spare, main)) return { state: "done" };
  const wanted = spares.find((item) => isWrittenAs(spare, item));
  if (!wanted) return { state: "changed" };
  const kind = kindOf(written);
  if ("text" in wanted && (kind === "checkText" || kind === "checkValue")) {
    return { state: "needsOther" };
  }
  const next: Locator = joinLocators([
    wanted,
    main,
    ...spares.filter((item) => item !== wanted),
  ]);
  return { state: "possible", line, step: withLocator(written, next) };
}

function SpareRow({
  path,
  opened,
  used,
}: {
  path: string;
  opened: OpenedYaml | undefined;
  used: UsedSpare;
}) {
  const { t } = useTranslation("results");
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const isUnsaved = useUnsavedTests(path);
  const [saving, setSaving] = useState(false);
  const { number, report, step, spare } = used;
  const swap = opened && swapFor(used, opened);
  const unsaved = opened !== undefined && isUnsaved(opened.file);
  const save = async (line: number, next: Step) => {
    if (!opened) return;
    const { file, version, steps } = opened;
    const [beforeEach = [], own = [], afterEach = []] = phases.map((phase) =>
      steps
        .filter((item) => item.phase === phase)
        .map((item, from) => ({
          step: item.line === line ? next : item.step,
          from,
        })),
    );
    setSaving(true);
    await attempt(async () => {
      try {
        await call("test.save", {
          path,
          file,
          version,
          steps: { beforeEach, steps: own, afterEach },
        });
      } finally {
        await refresh(path);
      }
    });
    setSaving(false);
  };
  return (
    <li className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span className="min-w-0 flex-[1_1_240px] [overflow-wrap:anywhere]">
        {`${number}. `}
        <StepText step={step} />
        <br />
        <code className="font-mono text-xs">{locatorText(spare)}</code>
      </span>
      {swap?.state === "possible" ? (
        <Button
          size="small"
          disabled={saving || unsaved}
          title={unsaved ? t("saveStepsFirst") : undefined}
          onClick={() => void save(swap.line, swap.step)}
        >
          {t("makeMain")}
        </Button>
      ) : (
        swap && (
          <span className="text-muted text-xs">
            {t(`spare.${swap.state}`, { file: report.file })}
          </span>
        )
      )}
    </li>
  );
}

export function UsedSpares({ path, test }: { path: string; test: TestReport }) {
  const { t } = useTranslation("results");
  const { file } = test;
  const { data } = useProjectQuery("test.open", { path, file });
  const used = usedSpares(test);
  if (used.length === 0) return null;
  const opened = data?.written === "yaml" ? data : undefined;
  return (
    <Notice tone="warning" title={t("usedSpare")}>
      <p>{t("usedSpareHelp")}</p>
      <ul aria-label={t("usedSpare")} className="flex flex-col gap-1.5 pt-1">
        {used.map((item) => (
          <SpareRow key={item.number} path={path} opened={opened} used={item} />
        ))}
      </ul>
    </Notice>
  );
}
