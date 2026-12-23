import type { Har, NetworkReport } from "@probevia/schema";
import { useEffect, useState } from "react";
import { useReportSource } from "./report-files.js";

export type LoadedNetwork =
  { state: "loading" } | { state: "missing" } | { state: "ready"; har: Har };

export function useNetwork(network: NetworkReport | undefined): LoadedNetwork {
  const [loaded, setLoaded] = useState<LoadedNetwork>({ state: "loading" });
  const { loadHar } = useReportSource();
  useEffect(() => {
    if (network === undefined) return;
    let current = true;
    loadHar(network).then((har) => {
      if (current)
        setLoaded(har ? { state: "ready", har } : { state: "missing" });
    });
    return () => {
      current = false;
    };
  }, [network, loadHar]);
  return loaded;
}
