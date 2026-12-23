export type ClaudeClient = "claude-desktop" | "claude-code";
export type Platform = "windows" | "macos";

export interface SetupOptions {
  client: ClaudeClient;
  platform: Platform;
  project: string;
  command?: readonly string[];
}

const serverName = "probevia";

function launchCommand({ platform, command }: SetupOptions): string[] {
  if (command) return [...command];
  return platform === "windows" ? ["cmd", "/c", serverName] : [serverName];
}

function quoted(argument: string): string {
  return /^[\w./:\\-]+$/.test(argument) ? argument : `"${argument}"`;
}

export function setupText(options: SetupOptions): string {
  const [command = serverName, ...first] = launchCommand(options);
  const args = [...first, "mcp", "--project", options.project];
  if (options.client === "claude-code") {
    const words = [command, ...args].map(quoted).join(" ");
    return `claude mcp add ${serverName} -- ${words}`;
  }
  return JSON.stringify(
    { mcpServers: { [serverName]: { command, args } } },
    null,
    2,
  );
}
