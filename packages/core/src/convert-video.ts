import { spawn } from "node:child_process";
import { access } from "node:fs/promises";

const longestReason = 300;
const convertTimeoutMs = 120_000;

export interface VideoFormat {
  resolution: string;
  frameRate: number;
}

async function bundledFfmpeg(): Promise<string[]> {
  try {
    const { default: path } = await import("ffmpeg-static");
    const file = path as unknown as string | null;
    if (file === null) return [];
    await access(file);
    return [file];
  } catch {
    return [];
  }
}

export async function findFfmpeg(): Promise<string[]> {
  return [...(await bundledFfmpeg()), "ffmpeg"];
}

function videoFilter({ resolution, frameRate }: VideoFormat): string {
  const [width, height] = resolution.split("x");
  const sized =
    height === undefined
      ? ["pad=ceil(iw/2)*2:ceil(ih/2)*2"]
      : [
          `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
          `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
        ];
  return [`fps=${frameRate}`, ...sized, "setsar=1"].join(",");
}

function runFfmpeg(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "ignore", "pipe"],
      timeout: convertTimeoutMs,
      windowsHide: true,
    });
    let output = "";
    child.stderr.on("data", (chunk) => {
      output += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) return resolve();
      const reason = output.trim().slice(-longestReason);
      reject(new Error(reason || `ffmpeg จบด้วย code ${code}`));
    });
  });
}

export async function convertToMp4(
  source: string,
  target: string,
  format: VideoFormat,
  commands: readonly string[],
): Promise<void> {
  const args = [
    ...["-hide_banner", "-loglevel", "error", "-y", "-i", source, "-an"],
    ...["-vf", videoFilter(format), "-g", String(format.frameRate * 2)],
    ...["-c:v", "libx264", "-preset", "veryfast", "-crf", "26"],
    ...["-pix_fmt", "yuv420p", "-movflags", "+faststart", target],
  ];
  for (const command of commands) {
    try {
      return await runFfmpeg(command, args);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  throw new Error("ไม่พบ ffmpeg");
}
