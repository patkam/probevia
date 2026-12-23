import type { Har, TestReport } from "@probevia/schema";

export function harFileName({ file, startedAt }: TestReport): string {
  const name = (file.split("/").at(-1) ?? file).replace(
    /\.probe\.(ya?ml|ts)$/,
    "",
  );
  const date = new Date(startedAt);
  const day = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
  return `${name}-run-${day}.har`;
}

export function saveHar(har: Har, fileName: string): void {
  const blob = new Blob([JSON.stringify(har, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
