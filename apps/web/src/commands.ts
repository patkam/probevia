import { repository } from "./releases";

const raw = "https://raw.githubusercontent.com/patkam/probevia/main";

export const testBuildsPage = `${repository}/actions/workflows/installer.yml`;

export const commands = {
  cliWindows: `irm ${raw}/install.ps1 | iex`,
  cliMac: `curl -fsSL ${raw}/install.sh | sh`,
  mcpWindows:
    "claude mcp add probevia -- cmd /c probevia mcp --project C:\\Users\\me\\shop",
  mcpMac: "claude mcp add probevia -- probevia mcp --project /Users/me/shop",
} as const;
