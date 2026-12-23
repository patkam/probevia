import { readFile } from "node:fs/promises";
import { type Har, networkScriptGlobal } from "@probevia/schema";
import type { AssetFolder } from "./asset-folder.js";
import type { ProjectContext } from "./config.js";
import { convertToMp4 } from "./convert-video.js";
import type { SessionRecording } from "./driver.js";
import { cleanHar, type StepStart, summarizeHar } from "./har.js";
import type { StepResult, TestRecording } from "./run-results.js";
import type { AttemptOutcome } from "./test-attempt.js";

export interface SaveRecordingOptions {
  project: ProjectContext;
  images: AssetFolder;
  ffmpeg: readonly string[];
  warn(message: string): void;
}

function reasonOf(error: unknown, { secrets }: ProjectContext): string {
  const message = error instanceof Error ? error.message : String(error);
  return secrets.mask(message.trim().replace(/\s+/g, " "));
}

async function saveVideo(
  { failure, recording }: AttemptOutcome,
  options: SaveRecordingOptions,
): Promise<Pick<TestRecording, "video" | "videoError">> {
  const { project, images, ffmpeg, warn } = options;
  const { capture } = project.config.settings;
  if (recording.videoError !== undefined) {
    const videoError = reasonOf(recording.videoError, project);
    warn(`บันทึก video ไม่ได้: ${videoError}`);
    return { videoError };
  }
  const unwanted =
    capture.video === "off" || (capture.video === "on-failure" && !failure);
  if (!recording.video || unwanted) return {};
  const { file } = recording.video;
  try {
    const converted = `${file}.mp4`;
    await convertToMp4(file, converted, capture, ffmpeg);
    return { video: await images.copy("video.mp4", converted) };
  } catch (error) {
    const videoError = `แปลงเป็น MP4 ไม่ได้ (${reasonOf(error, project)})`;
    try {
      const video = await images.copy("video.webm", file);
      warn(`เก็บ video เป็น WebM เพราะ${videoError}`);
      return { video, videoError };
    } catch (copyError) {
      const reason = reasonOf(copyError, project);
      warn(`บันทึก video ไม่ได้: ${reason}`);
      return { videoError: reason };
    }
  }
}

async function saveNetwork(
  { steps, recording }: AttemptOutcome,
  { project, images, warn }: SaveRecordingOptions,
): Promise<Pick<TestRecording, "network" | "networkError">> {
  try {
    if (recording.networkError !== undefined) {
      throw new Error(recording.networkError);
    }
    if (recording.har === undefined) return {};
    const recorded: Har = JSON.parse(await readFile(recording.har, "utf8"));
    const starts = steps.flatMap<StepStart>(({ startedAt }, index) =>
      startedAt === undefined ? [] : [{ number: index + 1, startedAt }],
    );
    const har = cleanHar(recorded, starts, project.secrets);
    const json = JSON.stringify(har);
    const network = {
      har: await images.save("network.har", json),
      script: await images.save(
        "network.js",
        `globalThis.${networkScriptGlobal}(${json});\n`,
      ),
      ...summarizeHar(har),
    };
    return { network };
  } catch (error) {
    const networkError = reasonOf(error, project);
    warn(`บันทึก network ไม่ได้: ${networkError}`);
    return { networkError };
  }
}

function placeInVideo(
  steps: readonly StepResult[],
  { video }: SessionRecording,
): StepResult[] {
  if (!video) return [...steps];
  return steps.map((step) =>
    step.startedAt === undefined
      ? step
      : {
          ...step,
          videoTimeMs: Math.max(0, step.startedAt - video.startedAt),
        },
  );
}

export async function saveRecording(
  outcome: AttemptOutcome,
  options: SaveRecordingOptions,
): Promise<TestRecording & { steps: StepResult[] }> {
  const video = await saveVideo(outcome, options);
  const network = await saveNetwork(outcome, options);
  const { steps, recording } = outcome;
  return {
    steps: video.video === undefined ? steps : placeInVideo(steps, recording),
    ...video,
    ...network,
  };
}
