import { mkdir, realpath } from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import {
  addTarget,
  configFileName,
  createProject,
  ProbeviaError,
} from "@probevia/core";
import { nonEmptyString } from "@probevia/schema";
import { z } from "zod";
import { defineTool, type Tool } from "./tool.js";
import type { Workspace } from "./workspace.js";

const target = z.strictObject({
  name: nonEmptyString.describe("ชื่อที่เทสต์ใช้อ้างอิง เช่น web"),
  baseUrl: nonEmptyString.describe("เช่น https://shop.example.com"),
});

async function realParent(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    const parent = dirname(path);
    return parent === path
      ? path
      : join(await realParent(parent), basename(path));
  }
}

async function insideProjects(path: string, folder: string): Promise<string> {
  const [real, allowed] = await Promise.all([
    realParent(resolve(folder, path)),
    realParent(folder),
  ]);
  const inside = relative(allowed, real);
  if (inside.startsWith("..") || isAbsolute(inside)) {
    throw new ProbeviaError({
      message: `สร้าง project ได้เฉพาะใน ${folder} เปลี่ยนโฟลเดอร์นี้ด้วย --projects-dir ของ probevia mcp`,
    });
  }
  return real;
}

export function projectTools(workspace: Workspace): Tool[] {
  return [
    defineTool({
      name: "create_project",
      description:
        "สร้างโปรเจกต์ใหม่แบบเดียวกับ probevia init โดยไม่เขียนทับโปรเจกต์เดิม หลังสร้างต้องให้คนตรวจก่อนจึงจะเปิดเว็บของโปรเจกต์นั้นได้",
      input: z.strictObject({
        path: nonEmptyString.describe("โฟลเดอร์ใหม่ เช่น shop-tests"),
        name: nonEmptyString.describe("ชื่อโปรเจกต์"),
        targets: z.array(target).min(1).describe("เว็บเป้าหมาย"),
        environments: z
          .record(nonEmptyString, nonEmptyString)
          .optional()
          .describe(
            'baseUrl ของเว็บแรกในแต่ละ environment เช่น {"dev":"https://dev.example.com"}',
          ),
      }),
      run: async ({ path, name, targets, environments }) => {
        const dir = await insideProjects(path, workspace.projectsDir);
        const names = targets.map((item) => item.name);
        if (new Set(names).size < names.length) {
          throw new ProbeviaError({ message: "มีชื่อเว็บเป้าหมายซ้ำกัน" });
        }
        const [first, ...others] = targets as [
          z.infer<typeof target>,
          ...z.infer<typeof target>[],
        ];
        await mkdir(dir, { recursive: true });
        const { created } = await createProject({
          dir,
          name,
          url: first.baseUrl,
          targetName: first.name,
          ...(environments ? { environments } : {}),
        });
        workspace.markCreated(dir);
        for (const other of others) {
          await addTarget({ file: join(dir, configFileName), ...other });
        }
        return [
          `สร้าง project "${name}" ที่ ${dir} แล้ว: ${created.join(", ")}`,
          `ให้คนตรวจ ${configFileName} แล้วเปิด MCP server ด้วย --project ของโฟลเดอร์นี้`,
        ].join("\n");
      },
    }),
    defineTool({
      name: "add_target",
      description:
        "เพิ่มเว็บเป้าหมายใน probevia.config.yaml ที่มีอยู่ เปิดเว็บนั้นได้ต่อเมื่อโดเมนอยู่ใน allowlist",
      input: target,
      run: async ({ name, baseUrl }) => {
        const { config } = await workspace.load();
        if (config.file === undefined) {
          throw new ProbeviaError({
            message: `ไม่พบ ${configFileName} ให้สร้างด้วย create_project ก่อน`,
          });
        }
        const { allowed, host } = await addTarget({
          file: config.file,
          name,
          baseUrl,
          processEnv: workspace.processEnv,
        });
        const alone = Object.keys(config.targets).length === 1;
        return [
          `เพิ่มเว็บเป้าหมาย "${name}" แล้ว`,
          allowed
            ? `เปิด ${host} ได้แล้ว`
            : `ยังเปิด ${host} ไม่ได้ ให้คนเพิ่ม "${host}" ใน mcp.allowlist ก่อน`,
          ...(alone ? ["ตอนนี้มีหลายเว็บ test ที่ไม่มี target ต้องระบุ target"] : []),
        ].join("\n");
      },
    }),
  ];
}
