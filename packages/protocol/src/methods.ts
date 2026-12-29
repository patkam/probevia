import { languages } from "@probevia/messages";
import type { Step } from "@probevia/schema";
import {
  browserSchema,
  configSchema,
  dataSourceSchema,
  downloadableBrowserSchema,
  elementKinds,
  flowFileShape,
  locatorSchema,
  nonEmptyString,
  poolNameSchema,
  stepSchema,
  variableNameSchema,
  variablesSchema,
} from "@probevia/schema";
import { z } from "zod";
import type {
  BrowserState,
  FlowSummary,
  MockviaStatus,
  OpenedFlow,
  OpenedTest,
  PoolImport,
  PoolRow,
  PoolSummary,
  ProjectOverview,
  ProjectSettings,
  ProjectSummary,
  RunPage,
  RunResults,
  SavedSteps,
  TestData,
  TestExport,
  TestImport,
  TestList,
  TestRun,
} from "./project.js";
import type { LocatorTrial } from "./recording.js";

const path = nonEmptyString;

const configChange = z.strictObject({
  path: z.tuple([configSchema.keyof()], nonEmptyString),
  value: z.json().optional(),
});

const secretValue = z.string().regex(/^[^\r\n]+$/);

const pool = {
  path,
  environment: nonEmptyString.optional(),
  pool: poolNameSchema,
};

const someFiles = z.array(nonEmptyString).min(1);

const dataRow = z.int().min(1);

const reportedTest = z.strictObject({
  file: nonEmptyString,
  name: z.string(),
  browser: browserSchema,
  row: dataRow.optional(),
});

const runFilters = {
  status: z.enum(["passed", "failed", "stopped"]).optional(),
  environment: nonEmptyString.optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
};

const editedSteps = z.array(
  z.strictObject({ step: stepSchema, from: z.int().min(0).optional() }),
);

const flowParams = flowFileShape.params.unwrap();

const dataFile = { path, data: dataSourceSchema, version: nonEmptyString };

const stepPlace = {
  phase: z.enum(["beforeEach", "steps", "afterEach"]),
  index: z.int().min(0),
};

const breakpoints = z.array(z.strictObject(stepPlace));

const labels = z.record(z.enum(elementKinds), z.string());

export const methodParams = {
  "engine.info": z.strictObject({}),
  "project.summary": z.strictObject({ path }),
  "project.settings": z.strictObject({ path }),
  "project.update": z.strictObject({
    path,
    changes: z.array(configChange).min(1),
  }),
  "project.changeUrl": z.strictObject({ path, url: nonEmptyString }),
  "secret.save": z.strictObject({
    path,
    name: z.string().regex(/^[A-Za-z_]\w*$/),
    value: secretValue,
    environment: nonEmptyString.optional(),
  }),
  "variable.saveSecret": z.strictObject({
    path,
    environment: nonEmptyString,
    name: variableNameSchema,
    value: secretValue.optional(),
  }),
  "environment.copy": z.strictObject({
    path,
    from: nonEmptyString,
    to: nonEmptyString,
  }),
  "mcp.latestLog": z.strictObject({ path }),
  "mockvia.status": z.strictObject({
    path,
    environment: nonEmptyString.optional(),
  }),
  "mockvia.useToken": z.strictObject({
    url: nonEmptyString,
    token: nonEmptyString.nullable(),
  }),
  "project.create": z.strictObject({
    location: path,
    name: nonEmptyString,
    url: nonEmptyString,
    browser: browserSchema.optional(),
    environments: z.record(nonEmptyString, nonEmptyString),
    language: z.enum(languages).optional(),
  }),
  "project.watch": z.strictObject({ path: path.nullable() }),
  "project.runs": z.strictObject({
    path,
    ...runFilters,
    limit: z.int().min(1).max(200),
    offset: z.int().min(0).optional(),
  }),
  "project.overview": z.strictObject({ path, from: z.iso.datetime() }),
  "tests.list": z.strictObject({ path }),
  "tests.rename": z.strictObject({
    path,
    file: nonEmptyString,
    name: nonEmptyString,
  }),
  "tests.duplicate": z.strictObject({
    path,
    file: nonEmptyString,
    name: nonEmptyString,
  }),
  "tests.delete": z.strictObject({ path, file: nonEmptyString }),
  "tests.setTags": z.strictObject({
    path,
    file: nonEmptyString,
    tags: z.array(z.string()),
  }),
  "tests.exportPlan": z.strictObject({ path, files: someFiles }),
  "tests.export": z.strictObject({
    path,
    files: someFiles,
    to: nonEmptyString,
  }),
  "tests.importPlan": z.strictObject({ path, from: someFiles }),
  "tests.import": z.strictObject({
    path,
    from: someFiles,
    version: nonEmptyString,
    choices: z.record(nonEmptyString, z.enum(["skip", "keep", "replace"])),
  }),
  "tests.move": z.strictObject({
    path,
    file: nonEmptyString,
    suite: z.string(),
  }),
  "test.open": z.strictObject({ path, file: nonEmptyString }),
  "test.save": z.strictObject({
    path,
    file: nonEmptyString,
    version: nonEmptyString,
    steps: z.strictObject({
      beforeEach: editedSteps,
      steps: editedSteps,
      afterEach: editedSteps,
    }),
    earlier: z.string().optional(),
  }),
  "test.markReviewed": z.strictObject({ path, file: nonEmptyString }),
  "test.setData": z.strictObject({
    path,
    file: nonEmptyString,
    data: dataSourceSchema.nullable(),
  }),
  "data.files": z.strictObject({ path }),
  "data.open": z.strictObject({ path, data: dataSourceSchema }),
  "data.setCell": z.strictObject({
    ...dataFile,
    row: dataRow,
    column: nonEmptyString,
    value: z.string(),
  }),
  "data.addRow": z.strictObject({
    ...dataFile,
    values: z.record(nonEmptyString, z.string()),
  }),
  "data.removeRow": z.strictObject({ ...dataFile, row: dataRow }),
  "step.yaml": z.strictObject({ step: stepSchema }),
  "flows.list": z.strictObject({ path }),
  "flow.open": z.strictObject({ path, file: nonEmptyString }),
  "flow.create": z.strictObject({
    path,
    name: nonEmptyString,
    params: flowParams,
    steps: z.array(stepSchema).min(1),
  }),
  "flow.save": z.strictObject({
    path,
    file: nonEmptyString,
    version: nonEmptyString,
    name: nonEmptyString,
    params: flowParams,
    steps: editedSteps,
    earlier: z.string().optional(),
  }),
  "flow.keepSession": z.strictObject({
    path,
    file: nonEmptyString,
    version: nonEmptyString,
    keep: z.boolean(),
  }),
  "flow.delete": z.strictObject({ path, file: nonEmptyString }),
  "run.start": z.strictObject({
    path,
    files: z.array(nonEmptyString).min(1).optional(),
    environment: nonEmptyString.optional(),
    language: z.enum(languages),
  }),
  "run.stop": z.strictObject({ runId: nonEmptyString }),
  "record.start": z.strictObject({
    path,
    environment: nonEmptyString.optional(),
    file: nonEmptyString.optional(),
    url: nonEmptyString.optional(),
    target: nonEmptyString.optional(),
    variables: variablesSchema.optional(),
    replay: z.array(stepSchema).optional(),
    record: z.boolean(),
    labels,
  }),
  "record.status": z.strictObject({
    status: z.enum(["recording", "paused", "picking"]),
  }),
  "record.add": z.strictObject({ step: stepSchema }),
  "record.remove": z.strictObject({ index: z.int().min(0) }),
  "record.tryLocator": z.strictObject({ locator: locatorSchema }),
  "record.save": z.strictObject({
    name: nonEmptyString,
    as: z.enum(["test", "flow"]).optional(),
  }),
  "record.close": z.strictObject({}),
  "debug.start": z.strictObject({
    path,
    file: nonEmptyString,
    environment: nonEmptyString.optional(),
    row: dataRow.optional(),
    breakpoints,
    inspect: z.boolean().optional(),
    labels,
  }),
  "debug.resume": z.strictObject({
    until: z.enum(["nextStep", "breakpoint"]),
    changes: z.array(z.strictObject({ ...stepPlace, step: stepSchema })),
  }),
  "debug.breakpoints": z.strictObject({ breakpoints }),
  "debug.pick": z.strictObject({ picking: z.boolean() }),
  "debug.tryLocator": z.strictObject({ locator: locatorSchema }),
  "debug.stop": z.strictObject({}),
  "thumbnail.read": z.strictObject({ path, file: nonEmptyString }),
  "run.results": z.strictObject({ path, runId: nonEmptyString }),
  "run.saveHar": z.strictObject({
    path,
    runId: nonEmptyString,
    har: nonEmptyString,
    to: nonEmptyString,
  }),
  "run.export": z.strictObject({
    path,
    runId: nonEmptyString,
    to: nonEmptyString,
  }),
  "runs.delete": z.strictObject({ path, before: z.iso.datetime().optional() }),
  "media.export": z.strictObject({
    path,
    runId: nonEmptyString,
    test: reportedTest,
    media: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("picture"), path: nonEmptyString }),
      z.strictObject({ kind: z.literal("video") }),
      z.strictObject({ kind: z.literal("all") }),
    ]),
    to: nonEmptyString,
  }),
  "test.history": z.strictObject({
    path,
    file: nonEmptyString,
    name: z.string(),
    browser: browserSchema,
    row: dataRow.optional(),
    limit: z.int().min(1).max(50),
  }),
  "pool.list": z.strictObject({
    path,
    environment: nonEmptyString.optional(),
  }),
  "pool.rows": z.strictObject(pool),
  "pool.import": z.strictObject({
    ...pool,
    source: z.union([
      z.strictObject({ file: nonEmptyString }),
      z.strictObject({ text: nonEmptyString }),
    ]),
  }),
  "pool.release": z.strictObject({
    ...pool,
    rows: z.array(nonEmptyString).min(1),
  }),
  "pool.setWarnAt": z.strictObject({
    path,
    pool: poolNameSchema,
    warnAt: z.int().min(0),
  }),
  "browser.status": z.strictObject({ browser: browserSchema }),
  "browser.list": z.strictObject({}),
  "browser.install": z.strictObject({ browser: downloadableBrowserSchema }),
  "browser.cancel": z.strictObject({ browser: downloadableBrowserSchema }),
} as const;

export interface MethodResults {
  "engine.info": { version: string };
  "project.summary": ProjectSummary;
  "project.settings": ProjectSettings;
  "project.update": ProjectSettings;
  "project.changeUrl": ProjectSettings;
  "secret.save": null;
  "variable.saveSecret": null;
  "environment.copy": null;
  "mcp.latestLog": { file: string | null };
  "mockvia.status": MockviaStatus;
  "mockvia.useToken": null;
  "project.create": ProjectSummary;
  "project.watch": null;
  "project.runs": RunPage;
  "project.overview": ProjectOverview;
  "tests.list": TestList;
  "tests.rename": null;
  "tests.duplicate": { file: string };
  "tests.delete": null;
  "tests.setTags": null;
  "tests.exportPlan": TestExport;
  "tests.export": null;
  "tests.importPlan": TestImport;
  "tests.import": { files: string[] };
  "tests.move": { file: string };
  "test.open": OpenedTest;
  "test.save": SavedSteps;
  "test.markReviewed": null;
  "test.setData": null;
  "data.files": { files: string[] };
  "data.open": TestData;
  "data.setCell": TestData;
  "data.addRow": TestData;
  "data.removeRow": TestData;
  "step.yaml": { text: string };
  "flows.list": FlowSummary[];
  "flow.open": OpenedFlow;
  "flow.create": { file: string };
  "flow.save": SavedSteps;
  "flow.keepSession": null;
  "flow.delete": null;
  "run.start": { runId: string };
  "run.stop": null;
  "record.start": null;
  "record.status": null;
  "record.add": null;
  "record.remove": null;
  "record.tryLocator": LocatorTrial;
  "record.save": { file: string };
  "record.close": { steps: Step[] };
  "debug.start": null;
  "debug.resume": null;
  "debug.breakpoints": null;
  "debug.pick": null;
  "debug.tryLocator": LocatorTrial;
  "debug.stop": null;
  "thumbnail.read": { image: string | null };
  "run.results": RunResults;
  "run.saveHar": null;
  "run.export": null;
  "runs.delete": { deleted: number };
  "media.export": null;
  "test.history": TestRun[];
  "pool.list": PoolSummary[];
  "pool.rows": PoolRow[];
  "pool.import": PoolImport;
  "pool.release": { released: number };
  "pool.setWarnAt": null;
  "browser.status": { installed: boolean };
  "browser.list": BrowserState[];
  "browser.install": null;
  "browser.cancel": null;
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
