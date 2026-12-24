import { spawnSync } from "node:child_process";

const lines = {
  chcp: "chcp",
  where: "where chcp",
  after: "chcp 65001 & chcp",
  same: "chcp 65001>nul & echo ไทย",
  and: "chcp 65001>nul && echo ไทย",
  nested: 'chcp 65001>nul & cmd /d /s /c "echo ไทย"',
  nestedDir: 'chcp 65001>nul & cmd /d /s /c "echo ไทย&echo "a b"&exit 3"',
  group: "chcp 65001>nul & (echo ไทย)",
  powershell:
    "chcp 65001>nul & powershell -NoProfile -Command \"Write-Output 'ไทย'\"",
  powershellPlain: "powershell -NoProfile -Command \"Write-Output 'ไทย'\"",
};
for (const windowsHide of [true, false])
  for (const [name, line] of Object.entries(lines)) {
    const { stdout, stderr, status } = spawnSync(line, {
      shell: true,
      windowsHide,
      stdio: ["ignore", "pipe", "pipe"],
    });
    console.log(
      windowsHide,
      name,
      status,
      JSON.stringify(stdout.toString()),
      stdout.toString("hex").slice(0, 80),
      JSON.stringify(stderr.toString()),
    );
  }
