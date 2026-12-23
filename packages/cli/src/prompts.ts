import { cancel, group, intro, select, text } from "@clack/prompts";
import { checkUrl } from "@probevia/core";
import type { InitAnswers } from "./io.js";
import { parseEnvironments } from "./parse-environments.js";

const automatic = "automatic" as const;

class Cancelled extends Error {}

const required = (value: string | undefined) =>
  value?.trim() ? undefined : "ต้องไม่ว่าง";

function environmentProblem(value: string | undefined): string | undefined {
  try {
    parseEnvironments(splitList(value));
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

function splitList(value = ""): string[] {
  return value.split(/[\s,]+/).filter((part) => part !== "");
}

export async function askInitQuestions(defaults: {
  name: string;
}): Promise<InitAnswers | undefined> {
  intro("สร้าง project ใหม่ของ Probevia");
  try {
    const answers = await group(
      {
        name: () =>
          text({
            message: "ชื่อ project",
            initialValue: defaults.name,
            validate: required,
          }),
        url: () =>
          text({
            message: "URL ของเว็บเป้าหมาย",
            placeholder: "https://example.com",
            validate: (value) => checkUrl(value ?? ""),
          }),
        environments: () =>
          text({
            message: "environment อื่น (ไม่ใส่ก็ได้)",
            placeholder: "dev=https://dev.example.com staging=https://...",
            validate: environmentProblem,
          }),
        browser: () =>
          select({
            message: "browser",
            options: [
              { value: automatic, label: "Chrome หรือ Edge ที่ลงในเครื่อง" },
              { value: "chrome" as const, label: "Google Chrome" },
              { value: "msedge" as const, label: "Microsoft Edge" },
              { value: "chromium" as const, label: "Chromium" },
              { value: "firefox" as const, label: "Firefox" },
              { value: "webkit" as const, label: "WebKit" },
            ],
          }),
      },
      {
        onCancel: () => {
          throw new Cancelled();
        },
      },
    );
    const { browser, ...others } = answers;
    return {
      ...others,
      ...(browser === automatic ? {} : { browser }),
      environments: parseEnvironments(splitList(answers.environments)),
    };
  } catch (error) {
    if (!(error instanceof Cancelled)) throw error;
    cancel("ยกเลิกแล้ว ไม่ได้สร้างไฟล์");
    return undefined;
  }
}
