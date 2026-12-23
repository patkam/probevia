import {
  EngineClient,
  EngineError,
  type EngineEvent,
  type EngineSocket,
  type Method,
  type MethodResults,
  type ParamsOf,
  subprotocolsOf,
} from "@probevia/protocol";
import {
  type UseQueryOptions,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePlatform } from "./platform.js";

type EngineStatus =
  | { phase: "connecting" }
  | { phase: "ready"; client: EngineClient; version: string; port: number }
  | { phase: "failed" };

interface Waiting {
  resolve(client: EngineClient): void;
  reject(error: Error): void;
}

type Listener = (event: EngineEvent) => void;

interface Engine {
  status: EngineStatus;
  retry(): void;
  connected(): Promise<EngineClient>;
  onEvent(listener: Listener): () => void;
}

const steadyAfterMs = 5000;
const EngineContext = createContext<Engine | undefined>(undefined);

export function EngineProvider({ children }: { children: ReactNode }) {
  const platform = usePlatform();
  const queries = useQueryClient();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<EngineStatus>({ phase: "connecting" });
  const listeners = useRef(new Set<Listener>());
  const waiting = useRef<Waiting[]>([]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt starts a new connection
  useEffect(() => {
    let disposed = false;
    let client: EngineClient | undefined;
    setStatus({ phase: "connecting" });
    const connect = async () => {
      const { port, token } = await platform.connectEngine();
      if (disposed) return;
      const address = `ws://127.0.0.1:${port}`;
      const socket = new WebSocket(address, subprotocolsOf(token));
      client = await EngineClient.connect(socket as EngineSocket);
      if (disposed) return client.close();
      const connectedAt = Date.now();
      client.onEvent((event) => {
        for (const listener of listeners.current) listener(event);
      });
      client.onClose(() => {
        if (disposed) return;
        if (Date.now() - connectedAt < steadyAfterMs) {
          setStatus({ phase: "failed" });
        } else setAttempt((count) => count + 1);
      });
      const { version } = await client.call("engine.info", {});
      if (disposed) return;
      setStatus({ phase: "ready", client, version, port });
      await queries.invalidateQueries();
    };
    connect().catch(() => {
      if (!disposed) setStatus({ phase: "failed" });
    });
    return () => {
      disposed = true;
      client?.close();
    };
  }, [attempt, platform, queries]);

  useEffect(() => {
    if (status.phase === "connecting") return;
    for (const { resolve, reject } of waiting.current.splice(0)) {
      if (status.phase === "ready") resolve(status.client);
      else reject(new EngineError("disconnected", "the engine did not start"));
    }
  }, [status]);

  const engine = useMemo(
    (): Engine => ({
      status,
      retry: () => setAttempt((count) => count + 1),
      connected: () => {
        if (status.phase === "ready") return Promise.resolve(status.client);
        return new Promise((resolve, reject) => {
          waiting.current.push({ resolve, reject });
          if (status.phase === "failed") setAttempt((count) => count + 1);
        });
      },
      onEvent: (listener) => {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
    }),
    [status],
  );
  return <EngineContext value={engine}>{children}</EngineContext>;
}

export function useEngine(): Engine {
  const engine = useContext(EngineContext);
  if (!engine) throw new Error("no engine");
  return engine;
}

export type Call = <Name extends Method>(
  method: Name,
  params: ParamsOf<Name>,
) => Promise<MethodResults[Name]>;

export function useCall(): Call {
  const { connected } = useEngine();
  return async (method, params) => (await connected()).call(method, params);
}

type ProjectMethod = {
  [Name in Method]: ParamsOf<Name> extends { path: string } ? Name : never;
}[Method];

export function useProjectQueryOptions() {
  const call = useCall();
  const { status } = useEngine();
  return <Name extends ProjectMethod>(
    method: Name,
    params: ParamsOf<Name> & { path: string },
  ): UseQueryOptions<MethodResults[Name]> => ({
    queryKey: [params.path, method, params],
    queryFn: () => call(method, params),
    enabled: status.phase === "ready",
  });
}

export function useProjectQuery<Name extends ProjectMethod>(
  method: Name,
  params: ParamsOf<Name> & { path: string },
) {
  return useQuery(useProjectQueryOptions()(method, params));
}

export function useRefreshProject(): (path: string) => Promise<void> {
  const queries = useQueryClient();
  return (path) => queries.invalidateQueries({ queryKey: [path] });
}
