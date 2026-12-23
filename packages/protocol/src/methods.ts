import { languages } from "@probevia/messages";
import {
  browserSchema,
  configSchema,
  elementKinds,
  locatorSchema,
  nonEmptyString,
  stepSchema,
  variablesSchema,
} from "@probevia/schema";
import { z } from "zod";
import type {
  ProjectSettings,
  ProjectSummary,
  RunSummary,
  TestList,
} from "./project.js";
import type { LocatorTrial } from "./recording.js";

const path = nonEmptyString;

const configChange = z.strictObject({
  path: z.tuple([configSchema.keyof()], nonEmptyString),
  value: z.json().optional(),
});

export const methodParams = {
  "engine.info": z.strictObject({}),
  "project.summary": z.strictObject({ path }),
  "project.settings": z.strictObject({ path }),
  "project.update": z.strictObject({
    path,
    changes: z.array(configChange).min(1),
  }),
  "project.changeUrl": z.strictObject({ path, url: nonEmptyString }),
  "project.create": z.strictObject({
    location: path,
    name: nonEmptyString,
    url: nonEmptyString,
    browser: browserSchema,
    environments: z.record(nonEmptyString, nonEmptyString),
  }),
  "project.watch": z.strictObject({ path: path.nullable() }),
  "project.runs": z.strictObject({ path, limit: z.int().min(1).max(200) }),
  "tests.list": z.strictObject({ path }),
  "tests.setTags": z.strictObject({
    path,
    file: nonEmptyString,
    tags: z.array(z.string()),
  }),
  "tests.move": z.strictObject({
    path,
    file: nonEmptyString,
    suite: z.string(),
  }),
  "run.start": z.strictObject({
    path,
    files: z.array(nonEmptyString).min(1).optional(),
    environment: nonEmptyString.optional(),
    language: z.enum(languages),
  }),
  "record.start": z.strictObject({
    path,
    environment: nonEmptyString.optional(),
    url: nonEmptyString.optional(),
    target: nonEmptyString.optional(),
    variables: variablesSchema.optional(),
    replay: z.array(stepSchema).optional(),
    record: z.boolean(),
    labels: z.record(z.enum(elementKinds), z.string()),
  }),
  "record.status": z.strictObject({
    status: z.enum(["recording", "paused", "picking"]),
  }),
  "record.add": z.strictObject({ step: stepSchema }),
  "record.remove": z.strictObject({ index: z.int().min(0) }),
  "record.tryLocator": z.strictObject({ locator: locatorSchema }),
  "record.save": z.strictObject({ name: nonEmptyString }),
  "record.close": z.strictObject({}),
  "thumbnail.read": z.strictObject({ path, file: nonEmptyString }),
  "browser.status": z.strictObject({ browser: browserSchema }),
  "browser.install": z.strictObject({ browser: browserSchema }),
} as const;

export interface MethodResults {
  "engine.info": { version: string };
  "project.summary": ProjectSummary;
  "project.settings": ProjectSettings;
  "project.update": ProjectSettings;
  "project.changeUrl": ProjectSettings;
  "project.create": ProjectSummary;
  "project.watch": null;
  "project.runs": RunSummary[];
  "tests.list": TestList;
  "tests.setTags": null;
  "tests.move": { file: string };
  "run.start": { runId: string };
  "record.start": null;
  "record.status": null;
  "record.add": null;
  "record.remove": null;
  "record.tryLocator": LocatorTrial;
  "record.save": { file: string };
  "record.close": null;
  "thumbnail.read": { image: string | null };
  "browser.status": { installed: boolean };
  "browser.install": null;
}

export type Method = keyof typeof methodParams & keyof MethodResults;

export type ParamsOf<Name extends Method> = z.infer<
  (typeof methodParams)[Name]
>;

export type ConfigChange = z.infer<typeof configChange>;

export type MethodHandlers = {
  [Name in Method]: (params: ParamsOf<Name>) => Promise<MethodResults[Name]>;
};

export function isMethod(name: string): name is Method {
  return Object.hasOwn(methodParams, name);
}
