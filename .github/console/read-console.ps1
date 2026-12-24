param([string]$Shell, [string]$Test, [string]$Out)

$ErrorActionPreference = 'Stop'
try {
  Add-Type -Namespace Probevia -Name Screen -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError = true)]
public static extern IntPtr GetStdHandle(int id);
[DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
public static extern bool ReadConsoleOutputCharacterW(IntPtr console, System.Text.StringBuilder text, uint length, uint start, out uint read);
'@
  if ($Shell -eq 'cmd') { cmd /c "probevia run $Test" } else { probevia run $Test }
  $exitCode = $LASTEXITCODE

  $width = [Console]::BufferWidth
  $console = [Probevia.Screen]::GetStdHandle(-11)
  $lines = foreach ($row in 0..[Console]::CursorTop) {
    $line = New-Object System.Text.StringBuilder ($width + 1)
    $read = [uint32]0
    $start = [uint32]($row * 65536)
    if (-not [Probevia.Screen]::ReadConsoleOutputCharacterW($console, $line, $width, $start, [ref]$read)) {
      throw "cannot read the console: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())"
    }
    $line.ToString(0, [Math]::Min($line.Length, $read)).TrimEnd()
  }
  [IO.File]::WriteAllLines($Out, [string[]]$lines)
  exit $exitCode
} catch {
  [IO.File]::WriteAllText($Out, ($_ | Out-String))
  exit 1
}
