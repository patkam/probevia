import { StepError } from "@probevia/core";
import type { StepActions } from "@probevia/schema";
import type { BrowserContext, Dialog } from "playwright-core";
import { collapse, compareText } from "./expect.js";
import type { StepClock } from "./poll.js";

type Expected = Exclude<StepActions["dialog"], string>;

export type AnswerDialog = (dialog: Dialog) => Promise<void>;

export const answerByDefault: AnswerDialog = (dialog) =>
  dialog.type() === "beforeunload" ? dialog.accept() : dialog.dismiss();

export class Dialogs {
  answerUnexpected: AnswerDialog = answerByDefault;
  #expected: Expected[] = [];
  #problem: StepError | undefined;

  constructor(context: BrowserContext) {
    context.on("dialog", (dialog) => {
      this.#answer(dialog).catch(() => {});
    });
  }

  expect(dialog: StepActions["dialog"]): void {
    this.#expected.push(
      typeof dialog === "string" ? { answer: dialog } : dialog,
    );
  }

  forget(): void {
    this.#expected = [];
    this.#problem = undefined;
  }

  async answered(clock: StepClock): Promise<void> {
    if (this.#expected.length > 0) {
      await clock.poll(async () =>
        this.#expected.length === 0 || this.#problem
          ? undefined
          : new StepError("เว็บไม่ได้เปิดกล่องข้อความหลัง step นี้", {
              kind: "dialog",
            }),
      );
    }
    if (this.#problem) throw this.#problem;
  }

  async #answer(dialog: Dialog): Promise<void> {
    const expected =
      dialog.type() === "beforeunload" ? undefined : this.#expected.shift();
    if (!expected) return this.answerUnexpected(dialog);
    const { answer, text, message } = expected;
    const problem =
      message === undefined
        ? undefined
        : compareText(dialog.message(), message, collapse, "dialog");
    if (problem) {
      this.#problem ??= problem.reworded((said) => `กล่องข้อความ: ${said}`);
      return dialog.dismiss();
    }
    if (answer === "dismiss") return dialog.dismiss();
    return dialog.accept(text ?? dialog.defaultValue());
  }
}
