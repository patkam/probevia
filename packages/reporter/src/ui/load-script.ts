import { toRelativeUrl } from "./format.js";

export function loadScript<Value>(
  receiver: string,
  path: string,
): Promise<Value | undefined> {
  return new Promise((resolve) => {
    let received: Value | undefined;
    const script = document.createElement("script");
    const finish = () => {
      script.remove();
      resolve(received);
    };
    script.addEventListener("load", finish);
    script.addEventListener("error", finish);
    Object.assign(globalThis, {
      [receiver]: (value: Value) => {
        const { currentScript } = document;
        currentScript?.dispatchEvent(
          new CustomEvent("received", { detail: value }),
        );
      },
    });
    script.addEventListener("received", (event) => {
      received = (event as CustomEvent<Value>).detail;
    });
    script.src = toRelativeUrl(path);
    document.head.append(script);
  });
}
