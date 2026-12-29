import { realpath, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  type EnvironmentVariables,
  loadProject,
  newMockviaSession,
  ProbeviaError,
  type ProjectContext,
  refusalFor,
  SecretRegistry,
} from "@probevia/core";
import type { Browser } from "@probevia/schema";

export interface WorkspaceOptions {
  project: string;
  projectsDir?: string;
  envName?: string;
  processEnv?: EnvironmentVariables;
  defaultBrowser?: Browser;
}

const defaultResultsDir = "probevia-results";
const turnedOff =
  "MCP server ของ project นี้ปิดอยู่ ให้คนเปิดในแอป Probevia ที่หน้าตั้งค่า หรือแก้ mcp.enabled ใน probevia.config.yaml เป็น true แล้วสั่งใหม่ได้เลย";
const notReviewed =
  "project นี้เพิ่งสร้างผ่าน MCP ให้คนตรวจ probevia.config.yaml แล้วเปิด MCP server ใหม่ก่อน จึงจะเปิดเว็บหรือ run test ได้";

export class Workspace {
  readonly secrets = new SecretRegistry();
  readonly mockviaSession = newMockviaSession();
  readonly dir: string;
  readonly projectsDir: string;
  readonly processEnv: EnvironmentVariables;
  readonly defaultBrowser: Browser | undefined;
  readonly #envName: string | undefined;
  readonly #created = new Set<string>();
  #resultsDir: string;
  #isEnabled = true;

  constructor(options: WorkspaceOptions) {
    this.dir = options.project;
    this.projectsDir = options.projectsDir ?? options.project;
    this.processEnv = options.processEnv ?? {};
    this.defaultBrowser = options.defaultBrowser;
    this.#envName = options.envName;
    this.#resultsDir = join(this.dir, defaultResultsDir);
  }

  get resultsDir(): string {
    return this.#resultsDir;
  }

  async load(envName = this.#envName): Promise<ProjectContext> {
    if (!(await stat(this.dir).catch(() => undefined))?.isDirectory()) {
      throw new ProbeviaError({ message: `ไม่พบโฟลเดอร์ ${this.dir}` });
    }
    const project = await loadProject({
      cwd: this.dir,
      processEnv: this.processEnv,
      defaultBrowser: this.defaultBrowser,
      secrets: this.secrets,
      ...(envName === undefined ? {} : { envName }),
    });
    this.#resultsDir = project.config.settings.resultsDir;
    this.#isEnabled = project.config.mcpEnabled;
    return project;
  }

  async checkEnabled(): Promise<void> {
    await this.load().catch(() => undefined);
    if (!this.#isEnabled) throw new ProbeviaError({ message: turnedOff });
  }

  async loadReviewed(envName?: string): Promise<ProjectContext> {
    const project = await this.load(envName);
    if (this.#created.has(await realpath(project.config.root))) {
      throw new ProbeviaError({ message: notReviewed });
    }
    return project;
  }

  markCreated(dir: string): void {
    this.#created.add(dir);
  }

  refuse(project: ProjectContext, url: string): string | undefined {
    return refusalFor(url, project.config.allowlist);
  }
}
