import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { StepPhase } from "@probevia/protocol";
import { isEnabled } from "@probevia/schema";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { DebugOf } from "../../app/debugging.js";
import {
  type DraftStep,
  isCompleteStep,
  phases,
  stepsIn,
} from "../../app/draft-model.js";
import type { OpenDraft } from "../../app/drafts.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { Thumbnail } from "../inspector/thumbnail.js";
import { StepText } from "../tests/step-text.js";
import { type UseProblem, useCallProblems } from "./flow-calls.js";
import { withEnabled } from "./step-kinds.js";
import {
  type ReadVariable,
  useVariableStates,
  VariableStates,
} from "./variable-states.js";

type RowPart = "up" | "down" | "sentence";

const partId = (id: string, part: RowPart) => `step-${part}-${id}`;

function useFocusNext() {
  const wanted = useRef<readonly string[]>([]);
  useEffect(() => {
    const targets = wanted.current;
    if (targets.length === 0) return;
    wanted.current = [];
    targets
      .map((id) => document.getElementById(id) as HTMLButtonElement | null)
      .find((element) => element && !element.disabled)
      ?.focus();
  });
  return (...targets: string[]) => {
    wanted.current = targets;
  };
}

interface StopMark {
  isSet: boolean;
  isNext: boolean;
  isPassed: boolean;
  onToggle(): void;
}

function StepNumber({
  number,
  stop,
}: {
  number: number;
  stop: StopMark | undefined;
}) {
  const { t } = useTranslation("editor");
  const shape =
    "mt-0.5 flex h-6 min-w-6.5 shrink-0 items-center justify-center rounded-[3px] text-xs";
  if (!stop) {
    return <span className={classNames(shape, "bg-hairline")}>{number}</span>;
  }
  const { isSet, isNext, isPassed, onToggle } = stop;
  return (
    <button
      type="button"
      aria-pressed={isSet}
      aria-label={t("breakpoint", { number })}
      title={t(isSet ? "removeBreakpoint" : "addBreakpoint")}
      onClick={onToggle}
      className={classNames(
        shape,
        isSet
          ? "bg-[#b3261e] text-white"
          : "bg-hairline hover:outline-2 hover:outline-[#b3261e]",
        isNext && "outline-2 outline-accent outline-offset-1",
      )}
    >
      {number}
      {isPassed && (
        <Check
          size={12}
          role="img"
          aria-label={t("stepDone")}
          className={isSet ? "text-white" : "text-passed"}
        />
      )}
    </button>
  );
}

interface RowProps {
  path: string;
  item: DraftStep;
  number: number;
  count: number;
  selected: boolean;
  problem: UseProblem | undefined;
  readVariable: ReadVariable;
  stop: StopMark | undefined;
  onSelect(): void;
  onMove(by: 1 | -1): void;
  onToggle(enabled: boolean): void;
  onRemove(): void;
}

function StepRow({
  path,
  item,
  number,
  count,
  selected,
  problem,
  readVariable,
  stop,
  onSelect,
  onMove,
  onToggle,
  onRemove,
}: RowProps) {
  const { t } = useTranslation(["editor", "recorder"]);
  const { id, step } = item;
  const sortable = useSortable({ id });
  const { attributes, listeners, transform, transition } = sortable;
  const enabled = isEnabled(step);
  return (
    <li
      ref={sortable.setNodeRef}
      aria-current={stop?.isNext ? "step" : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={classNames(
        "flex items-start gap-2 border-hairline border-b px-2 py-1.5 last:border-b-0",
        selected ? "bg-accent-soft" : "bg-white",
        sortable.isDragging && "relative z-10 shadow-md",
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        ref={sortable.setActivatorNodeRef}
        aria-label={t("drag", { number })}
        aria-roledescription={t("dragRole")}
        className="mt-1 cursor-grab touch-none text-muted"
      >
        <GripVertical size={16} aria-hidden />
      </button>
      <StepNumber number={number} stop={stop} />
      <button
        type="button"
        id={partId(id, "sentence")}
        aria-pressed={selected}
        onClick={onSelect}
        className={classNames(
          "min-h-7 min-w-0 flex-1 py-0.5 text-left [overflow-wrap:anywhere]",
          !enabled && "text-muted line-through",
        )}
      >
        <VariableStates value={readVariable}>
          <StepText step={step} />
        </VariableStates>
        {!isCompleteStep(step) && (
          <span className="ml-1.5 inline-flex items-center gap-1 text-failed text-xs">
            <TriangleAlert size={12} aria-hidden />
            {t("incomplete")}
          </span>
        )}
        {problem && isCompleteStep(step) && (
          <span className="flex items-center gap-1 text-[#6b5210] text-xs">
            <TriangleAlert size={12} aria-hidden />
            {t(`useProblem.${problem.kind}`, {
              names: problem.names.join(", "),
            })}
          </span>
        )}
      </button>
      {step.thumbnail && (
        <Thumbnail
          path={path}
          file={step.thumbnail}
          label={t("recorder:picture", { number })}
        />
      )}
      <label className="flex min-h-7 shrink-0 cursor-pointer items-center gap-1.5 text-soft text-xs">
        <input
          type="checkbox"
          aria-label={t("useStep", { number })}
          checked={enabled}
          onChange={({ target }) => onToggle(target.checked)}
        />
        {t("enabled")}
      </label>
      <span className="flex shrink-0">
        <Button
          id={partId(id, "up")}
          look="quiet"
          size="small"
          aria-label={t("moveUp", { number })}
          title={t("moveUpShort")}
          disabled={number === 1}
          onClick={() => onMove(-1)}
        >
          <ArrowUp size={14} aria-hidden />
        </Button>
        <Button
          id={partId(id, "down")}
          look="quiet"
          size="small"
          aria-label={t("moveDown", { number })}
          title={t("moveDownShort")}
          disabled={number === count}
          onClick={() => onMove(1)}
        >
          <ArrowDown size={14} aria-hidden />
        </Button>
        <Button
          look="quiet"
          size="small"
          aria-label={t("removeStep", { number })}
          title={t("removeShort")}
          onClick={onRemove}
        >
          <Trash2 size={14} aria-hidden />
        </Button>
      </span>
    </li>
  );
}

function useAnnouncements(steps: readonly DraftStep[]): Announcements {
  const { t } = useTranslation("editor");
  const numberOf = (id: UniqueIdentifier | undefined) =>
    steps.findIndex((item) => item.id === id) + 1;
  return {
    onDragStart: ({ active }) =>
      t("dragStarted", { number: numberOf(active.id) }),
    onDragOver: ({ active, over }) =>
      over
        ? t("dragOver", { number: numberOf(active.id), to: numberOf(over.id) })
        : undefined,
    onDragEnd: ({ active, over }) =>
      t("dragEnded", { number: numberOf(active.id), to: numberOf(over?.id) }),
    onDragCancel: ({ active }) =>
      t("dragCanceled", { number: numberOf(active.id) }),
  };
}

function PhaseSteps({
  path,
  phase,
  titled,
  editor,
  debug,
}: {
  path: string;
  phase: StepPhase;
  titled: boolean;
  editor: OpenDraft;
  debug: DebugOf;
}) {
  const { t } = useTranslation(["editor", "tests"]);
  const { draft, changeStep, removeStep, moveStep, select } = editor;
  const steps = stepsIn(draft.steps, phase);
  const focusNext = useFocusNext();
  const problems = useCallProblems(path, draft);
  const variablesOf = useVariableStates(path, editor);
  const announcements = useAnnouncements(steps);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const dropped = ({ active, over }: DragEndEvent) => {
    const to = steps.findIndex(({ id }) => id === over?.id);
    if (to !== -1 && active.id !== over?.id) moveStep(String(active.id), to);
  };
  return (
    <Card className="overflow-hidden">
      {titled && (
        <h2 className="border-line border-b bg-[#f4f5f6] px-3.5 py-1.5 text-muted text-xs">
          {t(`tests:phase.${phase}`)}
        </h2>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={dropped}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: t("dragHelp") },
        }}
      >
        <SortableContext items={steps} strategy={verticalListSortingStrategy}>
          <ol aria-label={t(`tests:phase.${phase}`)}>
            {steps.map((item, index) => {
              const { id, step } = item;
              return (
                <StepRow
                  path={path}
                  key={id}
                  item={item}
                  number={index + 1}
                  count={steps.length}
                  selected={id === draft.selected}
                  problem={problems.get(item)}
                  readVariable={variablesOf(item)}
                  stop={
                    draft.flow
                      ? undefined
                      : {
                          isSet: debug.stops.has(id),
                          isNext: debug.next?.id === id,
                          isPassed: debug.passed.has(id),
                          onToggle: () => debug.toggleStop(id),
                        }
                  }
                  onSelect={() => select(id)}
                  onToggle={(enabled) =>
                    changeStep(id, withEnabled(step, enabled))
                  }
                  onMove={(by) => {
                    focusNext(
                      partId(id, by === 1 ? "down" : "up"),
                      partId(id, "sentence"),
                    );
                    moveStep(id, index + by);
                  }}
                  onRemove={() => {
                    const next = steps[index + 1] ?? steps[index - 1];
                    if (next) focusNext(partId(next.id, "sentence"));
                    removeStep(id);
                  }}
                />
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
    </Card>
  );
}

export function StepList({
  path,
  editor,
  debug,
}: {
  path: string;
  editor: OpenDraft;
  debug: DebugOf;
}) {
  const { t } = useTranslation("editor");
  const { steps } = editor.draft;
  const used = phases.filter((phase) => stepsIn(steps, phase).length > 0);
  if (used.length === 0) {
    return <Card className="p-3.5 text-muted">{t("noSteps")}</Card>;
  }
  return used.map((phase) => (
    <PhaseSteps
      key={phase}
      path={path}
      phase={phase}
      titled={used.length > 1 || phase !== "steps"}
      editor={editor}
      debug={debug}
    />
  ));
}
