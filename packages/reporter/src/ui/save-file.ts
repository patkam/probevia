import { type Har, mediaScriptGlobal } from "@probevia/schema";
import { toRelativeUrl } from "./format.js";
import { loadScript } from "./load-script.js";

function saveUrl(url: string, fileName: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
}

function saveBlob(content: BlobPart, type: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  saveUrl(url, fileName);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function saveHar(har: Har, fileName: string): void {
  saveBlob(JSON.stringify(har, null, 2), "application/json", fileName);
}

export async function saveMedia(path: string, fileName: string) {
  const base64 = await loadScript<string>(mediaScriptGlobal, `${path}.js`);
  if (base64 === undefined) {
    saveUrl(toRelativeUrl(path), fileName);
    return;
  }
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  saveBlob(bytes, "application/octet-stream", fileName);
}
