export function formatTime(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const inKb = bytes / 1024;
  return inKb < 1024
    ? `${inKb.toFixed(1)} KB`
    : `${(inKb / 1024).toFixed(1)} MB`;
}

export function formatDate(iso: string, language: string): string {
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-GB";
  return new Date(iso).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function toRelativeUrl(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}
