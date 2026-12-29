import type { SimpleLocator, Step } from "@probevia/schema";
import { CallSource } from "./call-site.js";
import type { ProjectContext } from "./config.js";
import { ProbeviaError } from "./diagnostics.js";
import type {
  Driver,
  DriverSession,
  PageSnapshot,
  RefuseNavigation,
  SnapshotOptions,
} from "./driver.js";
import { isMockStep, runMockStep } from "./execute-step.js";
import {
  escapeLocator,
  passwordVariable,
  unescapeText,
  withFallback,
  writeLocators,
} from "./literal-text.js";
import { openLiveMocks } from "./mockvia-run.js";
import { looksSecret } from "./secrets.js";
import { timeoutFor } from "./test-attempt.js";
import { checkStep } from "./test-loader.js";
import type { TestMocks } from "./test-mocks.js";
import { asVariables, createUniqueValues } from "./unique-values.js";
import { interpolate } from "./variables.js";
import { withinTime } from "./within-time.js";

const environmentVariable = /\$\{env\.([A-Za-z_]\w*)\}/g;
const placeholder = "${";
const mostFallbacks = 2;
const snapshotTimeoutMs = 15_000;

export interface LiveSessionOptions {
  project: ProjectContext;
  driver: Driver;
  baseUrl?: string;
  refuseNavigation?: RefuseNavigation;
  mockviaSession?: string;
  saveScreenshot(name: string, png: Uint8Array): Promise<void>;
}

export class LiveSession {
  readonly #options: LiveSessionOptions;
  readonly #session: DriverSession;
  readonly #mocks: TestMocks | undefined;
  readonly #steps: Step[] = [];
  readonly #saved: Record<string, string> = asVariables(createUniqueValues());
  #hidPassword = false;

  private constructor(
    options: LiveSessionOptions,
    session: DriverSession,
    mocks: TestMocks | undefined,
  ) {
    this.#options = options;
    this.#session = session;
    this.#mocks = mocks;
  }

  static async open(options: LiveSessionOptions): Promise<LiveSession> {
    const { project, driver, baseUrl, refuseNavigation, mockviaSession } =
      options;
    const { config } = project;
    const mocks = await openLiveMocks(config, mockviaSession);
    const session = await driver.open({
      config,
      testFile: config.root,
      browser: config.settings.browser,
      ...(baseUrl === undefined ? {} : { baseUrl }),
      ...(refuseNavigation ? { refuseNavigation } : {}),
      ...(mocks ? { intercept: mocks } : {}),
    });
    return new LiveSession(options, session, mocks);
  }

  get steps(): readonly Step[] {
    return this.#steps;
  }

  get hidPassword(): boolean {
    return this.#hidPassword;
  }

  async perform(step: Step): Promise<void> {
    const { project, saveScreenshot } = this.#options;
    const resolved = this.#resolve(step);
    const timeoutMs = timeoutFor(resolved, project.config.settings.timeout);
    let recorded = step;
    let password: string | undefined;
    try {
      recorded = await this.#withBestLocators(step, resolved, timeoutMs);
      await withinTime(timeoutMs, (signal) => {
        if (isMockStep(resolved)) {
          return runMockStep(resolved, this.#mocks, { signal, timeoutMs });
        }
        return this.#session.execute(resolved, {
          signal,
          timeoutMs,
          usedFallback: () => {},
          typedPassword: (text) => {
            password = text;
            project.secrets.add("text", text);
          },
          saveValue: (name, value) => {
            if (looksSecret(name)) project.secrets.add(name, value);
            this.#saved[name] = value;
          },
          attachScreenshot: saveScreenshot,
          saveDownload: async () => {
            throw new Error("เก็บไฟล์ที่ดาวน์โหลดได้เฉพาะตอน run test");
          },
        });
      });
    } catch (error) {
      this.#forgetDialogs();
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(project.secrets.mask(message));
    }
    this.#steps.push(this.#withoutPassword(recorded, password));
  }

  #forgetDialogs(): void {
    const last = this.#steps.findLastIndex((step) => !("dialog" in step));
    this.#steps.splice(last + 1);
  }

  async snapshot(options: SnapshotOptions): Promise<PageSnapshot> {
    const { secrets } = this.#options.project;
    const read = this.#session.snapshot;
    if (!read) throw new Error("browser นี้อ่านหน้าเว็บให้ AI ไม่ได้");
    const page = await withinTime(snapshotTimeoutMs, () =>
      read.call(this.#session, options),
    );
    return {
      ...page,
      url: secrets.mask(page.url),
      title: secrets.mask(page.title),
      lines: page.lines.map((line) => secrets.mask(line)),
    };
  }

  async close(): Promise<void> {
    await this.#session.close();
    await this.#mocks?.finish();
  }

  #resolve(step: Step): Step {
    const { config, env, secrets } = this.#options.project;
    const source = new CallSource({ file: config.root, line: 1, column: 1 });
    for (const [, name = ""] of JSON.stringify(step).matchAll(
      environmentVariable,
    )) {
      secrets.add(name, env[name] ?? "");
    }
    const { value, diagnostics } = interpolate(
      step,
      { variables: { ...config.variables, ...this.#saved }, env, secrets },
      source,
      [],
    );
    const problems = [...checkStep(source, step, []), ...diagnostics];
    if (problems.length > 0) {
      throw new ProbeviaError(problems.map(({ message }) => ({ message })));
    }
    return value;
  }

  async #withBestLocators(
    step: Step,
    resolved: Step,
    timeoutMs: number,
  ): Promise<Step> {
    const best = (written: SimpleLocator, actual: SimpleLocator) =>
      this.#bestLocator(written, actual, timeoutMs);
    if ("click" in step && "click" in resolved) {
      return { ...step, click: await best(step.click, resolved.click) };
    }
    if ("doubleClick" in step && "doubleClick" in resolved) {
      const doubleClick = await best(step.doubleClick, resolved.doubleClick);
      return { ...step, doubleClick };
    }
    if ("read" in step && "read" in resolved) {
      const from = await best(step.read.from, resolved.read.from);
      return { ...step, read: { ...step.read, from } };
    }
    if ("type" in step && "type" in resolved) {
      const into = await best(step.type.into, resolved.type.into);
      return { ...step, type: { ...step.type, into } };
    }
    return step;
  }

  async #bestLocator(
    written: SimpleLocator,
    actual: SimpleLocator,
    timeoutMs: number,
  ): Promise<SimpleLocator & { fallback?: SimpleLocator[] }> {
    if (JSON.stringify(written).includes(placeholder)) return written;
    const found =
      (await this.#session.suggestLocators?.(actual, timeoutMs)) ?? [];
    const [primary = escapeLocator(written), ...others] = writeLocators(
      found,
      this.#options.project,
    );
    return withFallback([primary, ...others], mostFallbacks);
  }

  #withoutPassword(step: Step, password: string | undefined): Step {
    if (password === undefined || !("type" in step)) return step;
    if (unescapeText(step.type.text) !== password) {
      return step;
    }
    this.#hidPassword = true;
    return { ...step, type: { ...step.type, text: passwordVariable } };
  }
}
