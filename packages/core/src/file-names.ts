import type { StepReport, TestReport } from "@probevia/schema";

const longestFileName = 80;

export function safeFileName(name: string): string {
  const safe = [...name.replace(/[<>:"/\\|?*\p{Cc}]/gu, "-")]
    .slice(0, longestFileName)
    .join("");
  return safe.replace(/[. ]+$/, "") || "-";
}

const lastPart = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const extensionOf = (path: string) => path.slice(path.lastIndexOf("."));

function dayOf(iso: string): string {
  const date = new Date(iso);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

type NamedTest = Pick<TestReport, "file" | "row">;

function runNameOf({ file, row }: NamedTest): string {
  const name = lastPart(file).replace(/\.probe\.(ya?ml|ts)$/, "");
  return `${safeFileName(name)}-run${row ? `-row-${row.number}` : ""}`;
}

export function harFileName(
  test: NamedTest & Pick<TestReport, "startedAt">,
): string {
  return `${runNameOf(test)}-${dayOf(test.startedAt)}.har`;
}

export function pictureFileName(
  test: NamedTest,
  step: number,
  picture = 0,
): string {
  const order = picture === 0 ? "" : `-${picture + 1}`;
  return `${runNameOf(test)}-step-${step + 1}${order}.png`;
}

export function videoFileName(test: NamedTest, path: string): string {
  return `${runNameOf(test)}${extensionOf(path)}`;
}

export function mediaZipName(test: NamedTest): string {
  return `${runNameOf(test)}-media.zip`;
}

export function reportZipName(
  tests: readonly Pick<TestReport, "file">[],
  startedAt: string,
): string {
  const [first, ...others] = tests;
  const name =
    first && others.every(({ file }) => file === first.file)
      ? runNameOf({ file: first.file })
      : "probevia-run";
  return `${name}-${dayOf(startedAt)}-report.zip`;
}

export type ExportedMedia =
  { kind: "picture"; path: string } | { kind: "video" } | { kind: "all" };

export interface MediaFile {
  path: string;
  name: string;
}

export function mediaFilesOf({
  steps,
  video,
}: Pick<TestReport, "steps" | "video">): MediaFile[] {
  const pictures = steps.flatMap(({ step, screenshots }: StepReport, index) => {
    const order = String(index + 1).padStart(2, "0");
    const [action = "step"] = Object.keys(step ?? {});
    return screenshots.map(({ path }, picture) => ({
      path,
      name: `${order}-${action}${picture === 0 ? "" : `-${picture + 1}`}.png`,
    }));
  });
  return video
    ? [
        ...pictures,
        { path: video.path, name: `video${extensionOf(video.path)}` },
      ]
    : pictures;
}
