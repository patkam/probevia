import type { Browser } from "@probevia/schema";
import { createContext, type ReactNode, useContext, useState } from "react";
import { isFlowFile } from "./draft-model.js";

export interface ShownTest {
  file: string;
  name: string;
  browser: Browser;
  row?: number;
}

export const shownTest = ({
  file,
  name,
  browser,
  row,
}: Omit<ShownTest, "row"> & {
  row?: { number: number } | undefined;
}): ShownTest => ({
  file,
  name,
  browser,
  ...(row ? { row: row.number } : {}),
});

export interface Inspection {
  environment?: string | undefined;
  stopsBefore: boolean;
}

export type Screen =
  | { name: "dashboard" }
  | { name: "tests" }
  | {
      name: "test";
      file: string;
      line?: number;
      dataRow?: number;
      inspect?: Inspection;
    }
  | { name: "reusableSteps"; file?: string; line?: number; editing?: boolean }
  | {
      name: "pools";
      environment?: string | undefined;
      pool?: string;
      importing?: boolean;
    }
  | { name: "recorder"; as?: "flow" }
  | { name: "runs" }
  | { name: "run" }
  | { name: "result"; runId: string; test?: ShownTest }
  | { name: "settings"; secret?: string }
  | { name: "projects" };

export const screenOf = (file: string, line?: number): Screen => ({
  ...(isFlowFile(file)
    ? { name: "reusableSteps", editing: true }
    : { name: "test" }),
  file,
  ...(line === undefined ? {} : { line }),
});

interface Navigation {
  screen: Screen;
  go(screen: Screen): void;
}

const NavigationContext = createContext<Navigation | undefined>(undefined);

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [screen, go] = useState<Screen>({ name: "dashboard" });
  return (
    <NavigationContext value={{ screen, go }}>{children}</NavigationContext>
  );
}

export function useNavigation(): Navigation {
  const navigation = useContext(NavigationContext);
  if (!navigation) throw new Error("no navigation");
  return navigation;
}
