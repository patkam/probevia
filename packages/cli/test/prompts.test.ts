import { beforeEach, expect, it, vi } from "vitest";
import { askInitQuestions } from "../src/prompts.js";

interface Question {
  message: string;
  validate?: (value: string | undefined) => string | undefined;
}

const clack = vi.hoisted(() => ({
  answers: {} as Record<string, string>,
  questions: {} as Record<string, unknown>,
  failWith: undefined as Error | undefined,
  cancelled: false,
  cancel: vi.fn(),
}));

vi.mock("@clack/prompts", () => {
  const ask = async (question: unknown) => question;
  return {
    intro: () => {},
    cancel: clack.cancel,
    text: ask,
    select: ask,
    group: async (
      prompts: Record<string, () => Promise<unknown>>,
      { onCancel }: { onCancel: () => void },
    ) => {
      if (clack.failWith) throw clack.failWith;
      for (const [name, prompt] of Object.entries(prompts)) {
        clack.questions[name] = await prompt();
      }
      if (clack.cancelled) onCancel();
      return clack.answers;
    },
  };
});

beforeEach(() => {
  clack.cancelled = false;
  clack.failWith = undefined;
  clack.answers = {
    name: "shop",
    url: "https://example.com",
    environments: "dev=https://dev.example.com, qa=https://qa.example.com",
    browser: "firefox",
  };
});

it("turns the answers into project options", async () => {
  expect(await askInitQuestions({ name: "shop" })).toEqual({
    name: "shop",
    url: "https://example.com",
    environments: {
      dev: "https://dev.example.com",
      qa: "https://qa.example.com",
    },
    browser: "firefox",
  });
});

it("checks each answer while the person types", async () => {
  await askInitQuestions({ name: "shop" });
  const check = (name: string, value?: string) =>
    (clack.questions[name] as Question).validate?.(value);
  expect(check("name", " ")).toBe("ต้องไม่ว่าง");
  expect(check("name", "a")).toBeUndefined();
  expect(check("url")).toContain("ไม่ใช่ URL");
  expect(check("environments")).toBeUndefined();
  expect(check("environments", "dev")).toContain("ต้องเขียนแบบ");
});

it("returns nothing when cancelled", async () => {
  clack.cancelled = true;
  expect(await askInitQuestions({ name: "shop" })).toBeUndefined();
  expect(clack.cancel).toHaveBeenCalledOnce();
});

it("passes on other errors", async () => {
  clack.failWith = new Error("no terminal");
  await expect(askInitQuestions({ name: "a" })).rejects.toThrow("no terminal");
});
