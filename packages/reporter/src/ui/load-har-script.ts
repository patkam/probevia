import { type Har, networkScriptGlobal } from "@probevia/schema";
import { toRelativeUrl } from "./format.js";

export function loadHarScript(path: string): Promise<Har | undefined> {
  return new Promise((resolve) => {
    let received: Har | undefined;
    const script = document.createElement("script");
    const finish = () => {
      script.remove();
      resolve(received);
    };
    script.addEventListener("load", finish);
    script.addEventListener("error", finish);
    Object.assign(globalThis, {
      [networkScriptGlobal]: (har: Har) => {
        const { currentScript } = document;
        currentScript?.dispatchEvent(new CustomEvent("har", { detail: har }));
      },
    });
    script.addEventListener("har", (event) => {
      received = (event as CustomEvent<Har>).detail;
    });
    script.src = toRelativeUrl(path);
    document.head.append(script);
  });
}
