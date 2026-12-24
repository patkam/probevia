import {
  looksSecret,
  parsePoolReference,
  parseUniqueName,
  secretBehind,
} from "@probevia/schema";
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import type { DraftStep } from "../../app/draft-model.js";
import type { OpenDraft } from "../../app/drafts.js";
import { useProjectQuery } from "../../app/engine.js";
import { chosenEnvironment } from "../runs/environment.js";
import { savedBy } from "./used-variables.js";

const environmentPrefix = "env.";

export type VariableState =
  | { kind: "value"; value: string; environment: string }
  | { kind: "secret"; environment: string }
  | { kind: "missing"; environment: string }
  | { kind: "test" | "caller" | "earlier" | "unique" }
  | { kind: "pool"; pool: string };

export type ReadVariable = (name: string) => VariableState | undefined;

export const VariableStates = createContext<ReadVariable>(() => undefined);

export function useVariableStates(
  path: string,
  { variables: own, draft: { steps, flow: ownFlow } }: OpenDraft,
): (item: DraftStep) => ReadVariable {
  const { saved } = useAppState();
  const { data: summary } = useProjectQuery("project.summary", { path });
  const { data: settings } = useProjectQuery("project.settings", { path });
  const { data: flows } = useProjectQuery("flows.list", { path });
  const chosen = chosenEnvironment(saved, summary);
  const { data: pools = [] } = useProjectQuery("pool.list", {
    path,
    ...(chosen === undefined ? {} : { environment: chosen }),
  });
  if (!settings || !summary || !flows) return () => () => undefined;
  const environment = chosen ?? "";
  const missing: VariableState = { kind: "missing", environment };
  const { variables = {} } =
    settings.environments.find(({ name }) => name === chosen) ?? {};
  const secretState = (name: string): VariableState | undefined => {
    const secret = settings.secrets.find((known) => known.name === name);
    if (!secret) return undefined;
    return secret.missingIn.includes(environment)
      ? missing
      : { kind: "secret", environment };
  };
  const savedIn = ({ step }: DraftStep) => {
    if (!("use" in step)) return savedBy(step);
    const flow = flows.find((candidate) => candidate.flow === step.use);
    return flow?.steps.flatMap(savedBy) ?? [];
  };
  return (item) => (name) => {
    const reference = parsePoolReference(name);
    if (reference) {
      const pool = pools.find(({ name }) => name === reference.pool);
      return pool?.columns.some(({ name }) => name === reference.column)
        ? { kind: "pool", pool: pool.name }
        : missing;
    }
    if (parseUniqueName(name)) return { kind: "unique" };
    if (name.startsWith(environmentPrefix)) {
      return secretState(name.slice(environmentPrefix.length));
    }
    if (steps.slice(0, steps.indexOf(item)).flatMap(savedIn).includes(name)) {
      return { kind: "earlier" };
    }
    if (own.includes(name)) return { kind: ownFlow ? "caller" : "test" };
    if (Object.hasOwn(variables, name)) {
      const value = variables[name];
      const secret = secretBehind(value);
      if (secret !== undefined) return secretState(secret);
      return looksSecret(name)
        ? { kind: "secret", environment }
        : { kind: "value", value: String(value), environment };
    }
    return ownFlow ? undefined : missing;
  };
}

export function useVariableText(): (
  name: string,
) => { state: VariableState; text: string } | undefined {
  const { t } = useTranslation("editor");
  const read = useContext(VariableStates);
  return (name) => {
    const state = read(name);
    if (!state) return undefined;
    const place =
      "environment" in state && state.environment !== ""
        ? `${state.environment}: `
        : "";
    const text =
      state.kind === "value" && state.value === ""
        ? t("variableState.empty")
        : state.kind === "value"
          ? state.value
          : t(`variableState.${state.kind}`, {
              pool: state.kind === "pool" ? state.pool : "",
            });
    return { state, text: `${place}${text}` };
  };
}
