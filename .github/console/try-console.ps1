param([string]$Shell)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Get-ScreenPattern([string]$Text) {
  [regex]::Replace($Text, '\p{L}[\p{Mn}\u0E33]+', { param($letter) "(?:$letter|\uFFFD)" })
}

$test = Resolve-Path (Join-Path $PSScriptRoot 'thai.probe.yaml')
$source = Get-Content -Encoding UTF8 $test
$name = $source[0] -replace '^name: ', ''
$said = ([regex]'echo ([^"]+)"').Match($source -join "`n").Groups[1].Value

$project = Join-Path $env:RUNNER_TEMP "console-$Shell"
probevia init $project --url https://demo.playwright.dev
if ($LASTEXITCODE -ne 0) { exit 1 }
Copy-Item $test (Join-Path $project 'tests')

$seen = Join-Path $env:RUNNER_TEMP "console-$Shell.txt"
$reader = Join-Path $PSScriptRoot 'read-console.ps1'
$window = Start-Process powershell -PassThru -Wait -WorkingDirectory $project -ArgumentList @(
  '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$reader`"",
  '-Shell', $Shell, '-Test', 'tests/thai.probe.yaml', '-Out', "`"$seen`""
)
$screen = Get-Content -Raw -Encoding UTF8 $seen
Write-Host $screen
if ($window.ExitCode -ne 0) { throw "probevia run ended with $($window.ExitCode)" }
if ($screen -notmatch (Get-ScreenPattern $name)) { throw 'the Thai name is not readable in the console' }

$result = Get-ChildItem (Join-Path $project 'probevia-results') -Recurse -Filter results.json | Select-Object -First 1
$steps = (Get-Content -Raw -Encoding UTF8 $result.FullName | ConvertFrom-Json).tests[0].steps
foreach ($step in $steps) {
  $printed = $step.output.stdout.Trim()
  Write-Host "$($step.description): $printed"
  if ($printed -ne $said) { throw 'the shell step did not keep the Thai text' }
}
