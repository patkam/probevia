import { useAppState } from "../../app/app-state.js";
import type { Draft, DraftStep } from "../../app/draft-model.js";
import { useProjectQuery } from "../../app/engine.js";
import { chosenEnvironment } from "../runs/environment.js";
import { savedBy } from "./used-variables.js";

const environmentPrefix = "env.";

export function useMissingVariables(
  path: string,
  own: readonly string[],
  { steps, flow: ownFlow }: Draft,
  item: DraftStep,
): (name: string) => boolean {
  const { saved } = useAppState();
  const { data: summary } = useProjectQuery("project.summary", { path });
  const { data: settings } = useProjectQuery("project.settings", { path });
  const { data: flows } = useProjectQuery("flows.list", { path });
  if (!settings || !summary || !flows) return () => false;
  const chosen = chosenEnvironment(saved, summary);
  const environment = settings.environments.find(({ name }) => name === chosen);
  const earlier = steps.slice(0, steps.indexOf(item)).flatMap(({ step }) => {
    if (!("use" in step)) return savedBy(step);
    const flow = flows.find((candidate) => candidate.flow === step.use);
    return flow?.steps.flatMap(savedBy) ?? [];
  });
  const known = new Set([
    ...own,
    ...Object.keys(environment?.variables ?? {}),
    ...earlier,
  ]);
  return (name) => {
    if (!name.startsWith(environmentPrefix)) {
      return !ownFlow && !known.has(name);
    }
    const secret = settings.secrets.find(
      (item) => item.name === name.slice(environmentPrefix.length),
    );
    return secret?.missingIn.includes(chosen ?? "") ?? false;
  };
}
