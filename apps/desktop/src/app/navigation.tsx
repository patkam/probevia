import type { Browser } from "@probevia/schema";
import { createContext, type ReactNode, useContext, useState } from "react";

export interface ShownTest {
  file: string;
  name: string;
  browser: Browser;
}

export type Screen =
  | { name: "dashboard" }
  | { name: "tests" }
  | { name: "test"; file: string; line?: number }
  | { name: "reusableSteps" }
  | { name: "recorder" }
  | { name: "runs" }
  | { name: "run" }
  | { name: "result"; runId: string; test?: ShownTest }
  | { name: "settings" }
  | { name: "projects" };

interface Navigation {
  screen: Screen;
  go(screen: Screen): void;
}

const NavigationContext = createContext<Navigation | undefined>(undefined);

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [screen, go] = useState<Screen>({ name: "tests" });
  return (
    <NavigationContext value={{ screen, go }}>{children}</NavigationContext>
  );
}

export function useNavigation(): Navigation {
  const navigation = useContext(NavigationContext);
  if (!navigation) throw new Error("no navigation");
  return navigation;
}
