export function formatTime(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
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
