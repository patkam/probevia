import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  cartRoute,
  loginRoute,
  startMockvia,
} from "../../../packages/core/test/fake-mockvia.js";
import { engine, folder } from "./helpers.js";

const configOf = (mockvia: string) => ({
  "probevia.config.yaml": `version: 1\nname: shop\n${mockvia}`,
});

it("lists the mocks of the running Mockvia", async () => {
  const { default: _default, ...route } = loginRoute;
  const mockvia = await startMockvia({
    routes: [
      { ...route, matchers: [...(route.matchers ?? [])] },
      cartRoute,
      { ...cartRoute, id: "same-url", method: "PUT" },
      { ...cartRoute, id: "by-regex", url: { regex: "^/a" } },
    ],
  });
  const path = await folder(configOf(`mockvia: { url: "${mockvia.url}/" }\n`));
  const { client } = await engine();
  const status = await client.call("mockvia.status", { path });
  await mockvia.close();
  expect(status).toMatchObject({
    state: "ready",
    url: mockvia.url,
    project: "shop-demo",
    presets: ["down"],
    patterns: ["**/login", "**/carts/*"],
    mocks: [
      {
        id: "post-login",
        responses: [{ id: "ok-200", status: 200 }, {}, {}],
        matchers: [{ id: "right-password", response: "ok-200" }],
      },
      {
        id: "get-cart",
        defaultResponse: "ok-200",
        responses: [{ id: "ok-200" }, { id: "empty", status: 204 }],
      },
      {},
      { id: "by-regex", url: "^/a" },
    ],
  });
  const closed = await client.call("mockvia.status", { path });
  expect(closed).toMatchObject({
    state: "unreachable",
    url: mockvia.url,
    problem: { text: expect.stringContaining("ต่อ Mockvia") },
  });
});

it("keeps the settings of each environment apart", async () => {
  const path = await folder(
    configOf(
      "mockvia: { strict: true }\nenvironments:\n  dev: {}\n  uat: { mockvia: { enabled: false } }\n",
    ),
  );
  const { client } = await engine();
  expect(
    await client.call("mockvia.status", { path, environment: "uat" }),
  ).toEqual({ state: "off" });
  const settings = await client.call("project.update", {
    path,
    changes: [
      { path: ["mockvia", "intercept"], value: ["**/login"] },
      { path: ["environments", "uat", "mockvia"] },
    ],
  });
  expect(settings).toMatchObject({
    mockvia: { strict: true, intercept: ["**/login"] },
    environments: [{ mockvia: {} }, { mockvia: {} }],
  });
  const text = await readFile(join(path, "probevia.config.yaml"), "utf8");
  expect(text).not.toContain("enabled");
});
