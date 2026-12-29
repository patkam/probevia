import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type Driver,
  displayPath,
  LiveSession,
  looksSecret,
  ProbeviaError,
  type ProjectContext,
  safeFileName,
  stringifyTest,
  writeNewTest,
} from "@probevia/core";
import {
  nonEmptyString,
  type Step,
  simpleLocatorSchema,
  stepActionSchemas,
} from "@probevia/schema";
import { z } from "zod";
import { defineTool, type Tool } from "./tool.js";
import type { Workspace } from "./workspace.js";

export const snapshotTokens = 7500;
const screenshotFolder = "mcp-screenshots";

const locator = simpleLocatorSchema.describe(
  'element ที่ต้องการ ใช้ค่าหลัง → จาก web_snapshot ได้ทันที เช่น {"role":"button","name":"ค้นหา"}',
);

interface Draft {
  project: ProjectContext;
  target?: string;
  session: LiveSession;
  folder: string;
  pictures: number;
  lastPicture: string;
  open: boolean;
}

interface Destination {
  goto: string;
  target?: string;
  baseUrl?: string;
}

function destinationOf(url: string, project: ProjectContext): Destination {
  const targets = Object.entries(project.config.targets);
  const isFull = URL.canParse(url);
  if (!isFull) {
    const [only, another] = targets;
    if (!only || another) {
      throw new ProbeviaError({
        message: "ใส่ URL เต็ม เพราะ project นี้ไม่ได้มีเว็บเป้าหมายเดียว",
      });
    }
    const [target, { baseUrl }] = only;
    return { goto: url, target, baseUrl };
  }
  const { origin, pathname, search, hash } = new URL(url);
  const found = targets.find(
    ([, { baseUrl }]) =>
      URL.canParse(baseUrl) && new URL(baseUrl).origin === origin,
  );
  if (!found) return { goto: url };
  const [target, { baseUrl }] = found;
  return { goto: `${pathname}${search}${hash}`, target, baseUrl };
}

export class WebTools {
  readonly #workspace: Workspace;
  readonly #driver: Driver;
  #draft: Draft | undefined;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(workspace: Workspace, driver: Driver) {
    this.#workspace = workspace;
    this.#driver = driver;
  }

  tools(): Tool[] {
    return [
      defineTool({
        name: "web_open",
        description:
          "เปิดหน้าเว็บใน browser ที่เปิดค้างไว้ระหว่างคำสั่ง เปิดได้เฉพาะโดเมนที่โปรเจกต์อนุญาต ถ้ายังไม่มี browser จะเปิดให้และเริ่มบันทึก step ชุดใหม่",
        input: z.strictObject({
          url: nonEmptyString.describe("URL เต็ม หรือ path เช่น /cart"),
        }),
        run: ({ url }) => this.#inOrder(() => this.#openPage(url)),
      }),
      defineTool({
        name: "web_snapshot",
        description:
          "อ่านหน้าเว็บที่เปิดอยู่เป็นข้อความย่อ แต่ละ element ที่ใช้ได้มี locator หลังเครื่องหมาย → เรียกใหม่ทุกครั้งที่หน้าเปลี่ยน",
        input: z.strictObject({
          from: z
            .int()
            .min(0)
            .optional()
            .describe("อ่านต่อจากตำแหน่งที่ snapshot ก่อนหน้าบอก"),
        }),
        readOnly: true,
        run: ({ from = 0 }) => this.#inOrder(() => this.#snapshot(from)),
      }),
      defineTool({
        name: "web_click",
        description: "คลิก element",
        input: z.strictObject({ locator }),
        run: (input) =>
          this.#inOrder(() => this.#act({ click: input.locator })),
      }),
      defineTool({
        name: "web_type",
        description:
          "พิมพ์ข้อความลงในช่องแทนค่าเดิม ค่าลับให้ใช้ ${env.ชื่อ} จาก .env ของโปรเจกต์ แทนการพิมพ์ค่าจริง",
        input: z.strictObject({
          locator,
          text: stepActionSchemas.type.shape.text,
        }),
        run: ({ locator: into, text }) =>
          this.#inOrder(() => {
            if (looksSecret(JSON.stringify(into))) {
              this.#workspace.secrets.add("text", text);
            }
            return this.#act({ type: { into, text } });
          }),
      }),
      defineTool({
        name: "web_press",
        description: "กดปุ่มคีย์บอร์ดใน element ที่ใช้งานล่าสุด เช่น Enter",
        input: z.strictObject({
          key: stepActionSchemas.press.options[0].describe(
            "เช่น Enter, Escape หรือ Control+A",
          ),
        }),
        run: ({ key }) => this.#inOrder(() => this.#act({ press: key })),
      }),
      defineTool({
        name: "web_dialog",
        description:
          "บอกคำตอบของกล่องข้อความที่คำสั่งถัดไปจะเปิด เช่น กล่องยืนยันการลบ เรียกก่อนคำสั่งที่เปิดกล่อง ถ้าไม่เรียก กล่องจะถูกกดยกเลิก",
        input: z.strictObject({ dialog: stepActionSchemas.dialog }),
        run: ({ dialog }) => this.#inOrder(() => this.#act({ dialog })),
      }),
      defineTool({
        name: "web_tab",
        description: "ไปทำงานในแท็บอื่น เช่น แท็บที่เว็บเพิ่งเปิด หรือปิดแท็บปัจจุบัน",
        input: z.strictObject({ tab: stepActionSchemas.tab }),
        run: ({ tab }) => this.#inOrder(() => this.#act({ tab })),
      }),
      defineTool({
        name: "web_read",
        description:
          "เก็บข้อความของ element เป็นตัวแปร แล้วใช้ต่อด้วย ${ชื่อ} เช่น เลขที่คำสั่งซื้อที่เปลี่ยนทุกครั้ง",
        input: z.strictObject({
          locator,
          saveAs: stepActionSchemas.read.shape.saveAs,
          match: stepActionSchemas.read.shape.match,
        }),
        run: ({ locator: from, saveAs, match }) =>
          this.#inOrder(() =>
            this.#act({
              read: { from, saveAs, ...(match === undefined ? {} : { match }) },
            }),
          ),
      }),
      defineTool({
        name: "web_screenshot",
        description: "ถ่ายภาพหน้าเว็บที่เปิดอยู่ คืน path ของไฟล์ PNG",
        input: z.strictObject({ name: nonEmptyString.describe("ชื่อภาพ") }),
        run: ({ name }) => this.#inOrder(() => this.#screenshot(name)),
      }),
      defineTool({
        name: "web_close",
        description: "ปิด browser โดย step ที่ทำไว้ยังบันทึกเป็นเทสต์ด้วย save_test ได้",
        input: z.strictObject({}),
        run: () =>
          this.#inOrder(async () => {
            await this.#requireOpen().session.close();
            this.#markClosed();
            return "ปิด browser แล้ว";
          }),
      }),
      defineTool({
        name: "save_test",
        description:
          "บันทึก step ที่ทำผ่าน web_* ตั้งแต่เปิด browser เป็นไฟล์เทสต์ใน tests/ ให้คนตรวจต่อ โดยไม่เขียนทับไฟล์เดิม",
        input: z.strictObject({
          name: nonEmptyString.describe("ชื่อเทสต์"),
          tags: z.array(nonEmptyString).optional(),
        }),
        run: ({ name, tags }) =>
          this.#inOrder(() => this.#saveTest(name, tags)),
      }),
    ];
  }

  async close(): Promise<void> {
    if (!this.#draft?.open) return;
    this.#markClosed();
    await this.#draft.session.close();
  }

  #inOrder(action: () => Promise<string>): Promise<string> {
    const result = this.#queue.then(action);
    this.#queue = result.catch(() => {});
    return result;
  }

  #markClosed(): void {
    if (this.#draft) this.#draft.open = false;
  }

  #requireOpen(): Draft {
    if (!this.#draft?.open) {
      throw new ProbeviaError({
        message: "ยังไม่ได้เปิดหน้าเว็บ ให้เรียก web_open ก่อน",
      });
    }
    return this.#draft;
  }

  async #start(
    project: ProjectContext,
    { target, baseUrl }: Destination,
  ): Promise<Draft> {
    const draft: Omit<Draft, "session"> = {
      project,
      folder: join(
        project.config.settings.resultsDir,
        screenshotFolder,
        safeFileName(new Date().toISOString()),
      ),
      pictures: 0,
      lastPicture: "",
      open: true,
      ...(target === undefined ? {} : { target }),
    };
    const session = await LiveSession.open({
      project,
      driver: this.#driver,
      ...(baseUrl === undefined ? {} : { baseUrl }),
      refuseNavigation: (url) => this.#workspace.refuse(draft.project, url),
      mockviaSession: this.#workspace.mockviaSession,
      saveScreenshot: async (name, png) => {
        draft.pictures += 1;
        const order = String(draft.pictures).padStart(2, "0");
        const file = join(draft.folder, `${order}-${safeFileName(name)}.png`);
        await mkdir(draft.folder, { recursive: true });
        await writeFile(file, png);
        draft.lastPicture = `${file} (${png.byteLength} byte)`;
      },
    });
    return Object.assign(draft, { session });
  }

  async #openPage(url: string): Promise<string> {
    const project = await this.#workspace.loadReviewed();
    const destination = destinationOf(url, project);
    const full = new URL(destination.goto, destination.baseUrl).href;
    const refusal = this.#workspace.refuse(project, full);
    if (refusal !== undefined) throw new ProbeviaError({ message: refusal });
    if (!this.#draft?.open) {
      this.#draft = await this.#start(project, destination);
    }
    const draft = this.#draft;
    draft.project = project;
    const goto = draft.target === destination.target ? destination.goto : full;
    try {
      await draft.session.perform({ goto });
    } catch (error) {
      if (draft.session.steps.length === 0) await this.close();
      throw error;
    }
    return this.#describePage();
  }

  async #act(step: Step): Promise<string> {
    const { session } = await this.#refresh();
    await session.perform(step);
    return this.#describePage();
  }

  async #screenshot(name: string): Promise<string> {
    const draft = await this.#refresh();
    await draft.session.perform({ screenshot: name });
    return `บันทึกภาพแล้ว ${draft.lastPicture}`;
  }

  async #refresh(): Promise<Draft> {
    const draft = this.#requireOpen();
    draft.project = await this.#workspace.loadReviewed();
    return draft;
  }

  async #describePage(): Promise<string> {
    const { session } = this.#requireOpen();
    const { url, title } = await session.snapshot({ maxTokens: 0, from: 0 });
    return `สำเร็จ ตอนนี้อยู่ที่ ${url} "${title}"`;
  }

  async #snapshot(from: number): Promise<string> {
    const { session } = await this.#refresh();
    const page = await session.snapshot({ maxTokens: snapshotTokens, from });
    return [
      `หน้า "${page.title}" ${page.url}`,
      ...page.lines,
      ...(page.next === undefined
        ? []
        : [`ยังมีต่อ ให้เรียก web_snapshot ด้วย from ${page.next}`]),
    ].join("\n");
  }

  async #saveTest(name: string, tags: string[] | undefined): Promise<string> {
    const draft = this.#draft;
    if (!draft || draft.session.steps.length === 0) {
      throw new ProbeviaError({
        message: "ยังไม่มี step ให้บันทึก ให้เปิดเว็บด้วย web_open ก่อน",
      });
    }
    const { config } = draft.project;
    const test = {
      name,
      createdBy: "mcp" as const,
      needsReview: true,
      ...(tags && tags.length > 0 ? { tags } : {}),
      ...(draft.target === undefined ? {} : { target: draft.target }),
      steps: [...draft.session.steps],
    };
    const file = await writeNewTest(config.root, test);
    return [
      `บันทึกที่ ${displayPath(file, config.root)} แล้ว รอคนตรวจ`,
      ...(draft.session.hidPassword
        ? ["รหัสผ่านที่พิมพ์ไม่ได้ลงไฟล์ ให้คนตั้ง QA_PASSWORD ใน .env ก่อน run"]
        : []),
      "",
      stringifyTest(test),
    ].join("\n");
  }
}
