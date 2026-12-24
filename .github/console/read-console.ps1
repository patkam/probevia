param([string]$Shell, [string]$Test, [string]$Out)

if ($Shell -eq 'cmd') { cmd /c "probevia run $Test" } else { probevia run $Test }
$exitCode = $LASTEXITCODE

$screen = $Host.UI.RawUI
$area = New-Object System.Management.Automation.Host.Rectangle 0, 0, ($screen.BufferSize.Width - 1), $screen.CursorPosition.Y
$cells = $screen.GetBufferContents($area)
$lines = for ($row = 0; $row -lt $cells.GetLength(0); $row++) {
  $line = New-Object System.Text.StringBuilder
  for ($column = 0; $column -lt $cells.GetLength(1); $column++) {
    if ($cells[$row, $column].BufferCellType -ne 'Trailing') { [void]$line.Append($cells[$row, $column].Character) }
  }
  $line.ToString().TrimEnd()
}
[IO.File]::WriteAllLines($Out, [string[]]$lines)
exit $exitCode
