import {
  checkMockvia,
  type MockviaMatch,
  type MockviaRoute,
  mockProblem,
  mockviaClientFor,
  ProbeviaError,
} from "@probevia/core";
import { nonEmptyString, type StepActions } from "@probevia/schema";
import { z } from "zod";
import { defineTool, type Tool, toJson } from "./tool.js";
import type { Workspace } from "./workspace.js";

const turnedOff =
  "project นี้ยังไม่ได้ใช้ Mockvia ให้คนเพิ่ม mockvia ใน probevia.config.yaml หรือเปิดในหน้าตั้งค่าของแอป Probevia";
const noInput = z.strictObject({});

function summaryOf(route: MockviaRoute) {
  const { id, method, url, responses, matchers = [], override } = route;
  return {
    route: id,
    method,
    url,
    responses: Object.entries(responses).map(([response, details]) => ({
      response,
      status: details.status ?? 200,
      ...(details.label ? { label: details.label } : {}),
    })),
    matchers: matchers.map((matcher) => ({
      matcher: matcher.id,
      response: matcher.response,
    })),
    ...(route.default === undefined ? {} : { default: route.default }),
    ...(override === null ? {} : { override }),
  };
}

function describeMatch({
  outcome,
  mock,
  matcher,
  response,
  tried,
  forwarded,
}: MockviaMatch): string {
  const reasons = tried
    .filter(({ mismatches }) => mismatches.length > 0)
    .map(({ id, mismatches }) => ({
      matcher: id,
      mismatches: mismatches.map(({ part, name, message }) =>
        [part, name, message].filter(Boolean).join(" "),
      ),
    }));
  return toJson({
    outcome: forwarded ? "proxy" : outcome,
    ...(mock === undefined ? {} : { route: mock }),
    ...(matcher === undefined ? {} : { matcher }),
    ...(response === undefined ? {} : { response }),
    ...(reasons.length > 0 ? { notMatched: reasons } : {}),
  });
}

export function mockviaTools(workspace: Workspace): Tool[] {
  const connect = async () => {
    const { config } = await workspace.loadReviewed();
    if (!config.mockvia) throw new ProbeviaError({ message: turnedOff });
    const client = mockviaClientFor(config.mockvia, workspace.mockviaSession);
    if (!client.isLocal) await checkMockvia(client);
    return client;
  };
  const apply = async (mock: StepActions["mock"]) => {
    const client = await connect();
    const problem = mockProblem({ mock }, await client.routes());
    if (problem !== undefined) throw new ProbeviaError({ message: problem });
    if ("preset" in mock) await client.applyPreset(mock.preset);
    else await client.setOverride(mock.route, mock.response);
  };
  const untilReset =
    "มีผลกับหน้าเว็บที่เปิดอยู่จนกว่าจะเรียก mockvia_reset ถ้าจะตั้งให้ test ที่ run ให้ใส่ step mock ใน test";

  return [
    defineTool({
      name: "mockvia_list_routes",
      description:
        "ดู mock, response, matcher และ preset ทั้งหมดใน Mockvia ใช้ก่อน mockvia_override หรือก่อนเขียน step mock",
      input: noInput,
      readOnly: true,
      run: async () => {
        const client = await connect();
        const { routes, presets, activePreset } = await client.routes();
        return toJson({
          routes: routes.map(summaryOf),
          presets,
          activePreset: activePreset?.name ?? null,
        });
      },
    }),
    defineTool({
      name: "mockvia_override",
      description: `ให้ mock ตอบ response ที่เลือกเสมอ ${untilReset}`,
      input: z.strictObject({
        route: nonEmptyString.describe("id ของ mock"),
        response: nonEmptyString.describe("id ของ response ใน mock นั้น"),
      }),
      run: async (mock) => {
        await apply(mock);
        return `mock "${mock.route}" ตอบ "${mock.response}" แล้ว ${untilReset}`;
      },
    }),
    defineTool({
      name: "mockvia_apply_preset",
      description: `ใช้ preset ที่ตั้ง response ของหลาย mock พร้อมกัน ${untilReset}`,
      input: z.strictObject({ preset: nonEmptyString.describe("ชื่อ preset") }),
      run: async (mock) => {
        await apply(mock);
        return `ใช้ preset "${mock.preset}" แล้ว ${untilReset}`;
      },
    }),
    defineTool({
      name: "mockvia_reset",
      description:
        "ยกเลิก override และ preset ทั้งหมด ให้ทุก mock กลับไปเลือก response ด้วย matcher",
      input: noInput,
      run: async () => {
        await (await connect()).reset();
        return "ทุก mock กลับไปใช้ matcher แล้ว";
      },
    }),
    defineTool({
      name: "mockvia_match",
      description:
        "ถามว่า request นี้จะได้ mock, matcher และ response ไหน พร้อมเหตุผลของ matcher ที่ไม่ตรง โดยไม่ส่ง request จริง",
      input: z.strictObject({
        method: nonEmptyString.describe("เช่น POST"),
        url: nonEmptyString.describe("path หรือ URL เต็ม เช่น /login"),
        query: z
          .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
          .optional()
          .describe("query เพิ่มจากที่อยู่ใน url"),
        body: z.json().optional().describe("body เป็น JSON หรือข้อความที่ส่งตามนั้น"),
      }),
      readOnly: true,
      run: async ({ method, url, query = {}, body }) => {
        const client = await connect();
        if (!URL.canParse(url, "http://localhost")) {
          throw new ProbeviaError({ message: `url "${url}" เขียนไม่ถูก` });
        }
        const target = new URL(url, "http://localhost");
        for (const [name, value] of Object.entries(query)) {
          target.searchParams.append(name, String(value));
        }
        const isText = typeof body === "string";
        return describeMatch(
          await client.match({
            method: method.toUpperCase(),
            url: `${target.pathname}${target.search}`,
            ...(body === undefined
              ? {}
              : {
                  headers: {
                    "content-type": isText ? "text/plain" : "application/json",
                  },
                  body: isText ? body : JSON.stringify(body),
                }),
          }),
        );
      },
    }),
  ];
}
