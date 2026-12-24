import { languages } from "@probevia/messages";
import { nonEmptyString } from "@probevia/schema";
import { z } from "zod";

export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

const savedStateSchema = z.object({
  language: z.enum(languages).optional(),
  theme: z.enum(themes).optional(),
  checkForUpdates: z.boolean().optional(),
  projects: z.array(z.object({ path: nonEmptyString, name: nonEmptyString })),
  current: nonEmptyString.optional(),
  environments: z.record(z.string(), nonEmptyString),
});

export type SavedState = z.infer<typeof savedStateSchema>;
export type SavedProject = SavedState["projects"][number];

export function readSavedState(value: unknown): SavedState {
  const parsed = savedStateSchema.safeParse(value);
  return parsed.success ? parsed.data : { projects: [], environments: {} };
}

export function withProject(
  state: SavedState,
  project: SavedProject,
): SavedState {
  const known = state.projects.some(({ path }) => path === project.path);
  return {
    ...state,
    projects: known
      ? state.projects.map((item) =>
          item.path === project.path ? project : item,
        )
      : [...state.projects, project],
  };
}

export function withoutProject(state: SavedState, path: string): SavedState {
  const { current, ...rest } = state;
  const projects = state.projects.filter((project) => project.path !== path);
  const { [path]: _environment, ...environments } = state.environments;
  const next = current === path ? projects[0]?.path : current;
  return {
    ...rest,
    projects,
    environments,
    ...(next === undefined ? {} : { current: next }),
  };
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

export function parentOf(path: string): string {
  return path.replace(/[\\/]+$/, "").replace(/[^\\/]+$/, "");
}
