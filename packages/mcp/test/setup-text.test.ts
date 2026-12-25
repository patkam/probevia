import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { setupText } from "../src/index.js";

it("writes the config of Claude Desktop", () => {
  const project = "C:\\Users\\me\\shop";
  const text = setupText({
    client: "claude-desktop",
    platform: "windows",
    project,
  });
  expect(JSON.parse(text)).toEqual({
    mcpServers: {
      probevia: {
        command: "cmd",
        args: ["/c", "probevia", "mcp", "--project", project],
      },
    },
  });
});

it("writes the command of Claude Code", () => {
  expect(
    setupText({ client: "claude-code", platform: "macos", project: "." }),
  ).toBe("claude mcp add probevia -- probevia mcp --project .");
  expect(
    setupText({
      client: "claude-code",
      platform: "macos",
      project: "/Users/me/my shop",
      command: ["node", "/opt/probevia/main.js"],
    }),
  ).toBe(
    'claude mcp add probevia -- node /opt/probevia/main.js mcp --project "/Users/me/my shop"',
  );
});

it("matches the text in the guide", async () => {
  const guide = await readFile(
    new URL("../../../docs/mcp.md", import.meta.url),
    "utf8",
  );
  const blocks = [...guide.matchAll(/```(?:json|sh)\r?\n(.*?)```/gs)].map(
    ([, text = ""]) => text.replaceAll("\r", "").trim(),
  );
  const evenlySpaced = blocks.map((text) =>
    text.startsWith("{") ? JSON.stringify(JSON.parse(text), null, 2) : text,
  );
  const folders = {
    windows: "C:\\Users\\me\\shop",
    macos: "/Users/me/shop",
  };
  for (const client of ["claude-desktop", "claude-code"] as const) {
    for (const platform of ["windows", "macos"] as const) {
      const project = folders[platform];
      const command =
        client === "claude-desktop" && platform === "macos"
          ? ["/Users/me/.probevia/bin/probevia"]
          : undefined;
      expect(evenlySpaced).toContain(
        setupText({ client, platform, project, command }),
      );
    }
  }
  const windowsApp = "C:\\Users\\me\\AppData\\Local\\Probevia";
  const macApp = "/Applications/Probevia.app/Contents";
  const apps = {
    windows: [
      `${windowsApp}\\probevia-node.exe`,
      `${windowsApp}\\engine\\dist\\cli.mjs`,
    ],
    macos: [
      `${macApp}/MacOS/probevia-node`,
      `${macApp}/Resources/engine/dist/cli.mjs`,
    ],
  };
  for (const platform of ["windows", "macos"] as const) {
    expect(evenlySpaced).toContain(
      setupText({
        client: "claude-desktop",
        platform,
        project: folders[platform],
        command: apps[platform],
      }),
    );
  }
});
