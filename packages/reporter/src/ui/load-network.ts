import {
  type Har,
  type NetworkReport,
  networkScriptGlobal,
} from "@probevia/schema";
import { useEffect, useState } from "react";
import { toRelativeUrl } from "./format.js";

export type LoadedNetwork =
  { state: "loading" } | { state: "missing" } | { state: "ready"; har: Har };

function loadHar(path: string): Promise<Har | undefined> {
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

export function useNetwork(network: NetworkReport | undefined): LoadedNetwork {
  const [loaded, setLoaded] = useState<LoadedNetwork>({ state: "loading" });
  const path = network?.script;
  useEffect(() => {
    if (path === undefined) return;
    let current = true;
    loadHar(path).then((har) => {
      if (current)
        setLoaded(har ? { state: "ready", har } : { state: "missing" });
    });
    return () => {
      current = false;
    };
  }, [path]);
  return loaded;
}
