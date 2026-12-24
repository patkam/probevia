import { type StepContext, StepError } from "@probevia/core";
import type { StepActions } from "@probevia/schema";
import type { Page, Locator as PageLocator } from "playwright-core";
import { collapse } from "./expect.js";
import { find, targetOf } from "./locate.js";
import { isPasswordField } from "./page-snapshot.js";
import type { StepClock } from "./poll.js";

function shownIn(element: PageLocator, timeout: number): Promise<string> {
  return element
    .inputValue({ timeout })
    .catch(() => element.innerText({ timeout }));
}

function partOf(text: string, match: string | undefined): string | undefined {
  if (match === undefined) return text || undefined;
  const found = new RegExp(match, "u").exec(text);
  return (found?.[1] ?? found?.[0]) || undefined;
}

export async function readValue(
  page: Page,
  { from, saveAs, match }: StepActions["read"],
  clock: StepClock,
  saveValue: StepContext["saveValue"],
): Promise<void> {
  const { description, element } = await find(targetOf(page, from), clock);
  if (await isPasswordField(element)) {
    throw new StepError(`${description}: เก็บค่าจากช่องรหัสผ่านไม่ได้`);
  }
  let problem: StepError | undefined;
  await clock.poll(async () => {
    const shown = await shownIn(element, clock.remainingMs).catch((error) => {
      if (problem) return undefined;
      throw error;
    });
    if (shown === undefined) return problem;
    const text = collapse(shown);
    const value = partOf(text, match);
    if (value !== undefined) {
      saveValue(saveAs, value);
      return undefined;
    }
    problem = new StepError(
      text === ""
        ? `${description}: ไม่มีข้อความให้เก็บ`
        : `${description}: ไม่พบส่วนที่ตรงกับ /${match}/ ใน "${text}"`,
    );
    return problem;
  });
}
