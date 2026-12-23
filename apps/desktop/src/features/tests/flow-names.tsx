import { createContext, type ReactNode, useContext, useMemo } from "react";
import { useProjectQuery } from "../../app/engine.js";

export interface FlowName {
  name: string;
  count: number;
}

export type FlowNames = ReadonlyMap<string, FlowName>;

const FlowNamesContext = createContext<FlowNames>(new Map());

export function FlowNamesProvider({
  path,
  children,
}: {
  path: string;
  children: ReactNode;
}) {
  const { data } = useProjectQuery("flows.list", { path });
  const names = useMemo(
    () =>
      new Map(
        data
          ?.filter(({ readable }) => readable)
          .map(({ flow, name, steps }) => [
            flow,
            { name, count: steps.length },
          ]),
      ),
    [data],
  );
  return <FlowNamesContext value={names}>{children}</FlowNamesContext>;
}

export const useFlowNames = (): FlowNames => useContext(FlowNamesContext);
