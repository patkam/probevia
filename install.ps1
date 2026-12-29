param([switch]$Uninstall)

& {
  param([bool]$Uninstall)

  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $nodeLine = 'v26'
  $pnpmVersion = '12.23.0'
  $sourceUrl = 'https://codeload.github.com/patkam/probevia/zip'
  $tar = Join-Path $env:SystemRoot 'System32\tar.exe'

  function Get-Setting($Name, $Default) {
    $value = [Environment]::GetEnvironmentVariable($Name)
    if ($value) { $value } else { $Default }
  }

  $installHome = Get-Setting 'PROBEVIA_HOME' (Join-Path $env:LOCALAPPDATA 'Probevia')
  $ref = Get-Setting 'PROBEVIA_REF' 'main'
  $browsers = Get-Setting 'PROBEVIA_BROWSERS' 'auto'
  $editPath = (Get-Setting 'PROBEVIA_EDIT_PATH' '1') -eq '1'
  $bin = Join-Path $installHome 'bin'
  $mark = Join-Path $installHome 'installed-by-script'

  function Invoke-Tool([string]$Command, [string[]]$Arguments) {
    $previousEncoding = [Console]::OutputEncoding
    try {
      [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
      & $Command @Arguments | Out-Host
    } finally {
      [Console]::OutputEncoding = $previousEncoding
    }
    if ($LASTEXITCODE -ne 0) {
      throw "ติดตั้งไม่สำเร็จ: $Command จบด้วย exit code $LASTEXITCODE"
    }
  }

  function Invoke-Logged([string]$Command, [string[]]$Arguments, [string]$Log) {
    $quoted = $Arguments | ForEach-Object { if ($_ -match '\s') { "`"$_`"" } else { $_ } }
    $line = "`"$Command`" $($quoted -join ' ') >> `"$Log`" 2>&1"
    $process = Start-Process $env:ComSpec "/d /s /c `"$line`"" -NoNewWindow -PassThru -Wait
    if ($process.ExitCode -ne 0) {
      Get-Content $Log -Tail 40 -Encoding UTF8 | Out-Host
      throw 'สร้าง Probevia ไม่ได้ ดูข้อความด้านบน'
    }
  }

  function Remove-Installed([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
      [IO.Directory]::Delete("\\?\$Path", $true)
    }
  }

  function Test-Node([string]$Node) {
    if (-not (Test-Path -LiteralPath $Node)) { return $false }
    $version = [version]((& $Node --version).TrimStart('v'))
    ($version.Major -ge 26) -or
      ($version.Major -eq 24 -and $version.Minor -ge 11) -or
      ($version.Major -eq 22 -and $version.Minor -ge 18)
  }

  function Install-Node([string]$Work) {
    $base = "https://nodejs.org/dist/latest-$nodeLine.x"
    $machine = if ('ARM64' -in $env:PROCESSOR_ARCHITECTURE, $env:PROCESSOR_ARCHITEW6432) { 'arm64' } else { 'x64' }
    $sums = Join-Path $Work 'shasums.txt'
    Invoke-WebRequest -UseBasicParsing "$base/SHASUMS256.txt" -OutFile $sums
    $line = Get-Content $sums | Where-Object { $_ -match "\snode-v[\d.]+-win-$machine\.zip$" } | Select-Object -First 1
    if (-not $line) { throw "ติดตั้งไม่สำเร็จ: ไม่พบ Node.js สำหรับ win-$machine" }
    $expected, $archive = $line -split '\s+'
    Write-Host "  ดาวน์โหลด $archive"
    $zip = Join-Path $Work 'node.zip'
    Invoke-WebRequest -UseBasicParsing "$base/$archive" -OutFile $zip
    if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $expected) {
      throw 'ติดตั้งไม่สำเร็จ: ไฟล์ Node.js ที่ดาวน์โหลดมาไม่ตรงกับ checksum'
    }
    $unpacked = Join-Path $Work 'node'
    New-Item -ItemType Directory $unpacked | Out-Null
    Invoke-Tool $tar @('-xf', $zip, '-C', $unpacked, '--strip-components', '1')
    $target = Join-Path $installHome 'node'
    Remove-Installed $target
    [IO.Directory]::Move($unpacked, $target)
  }

  function Get-Node([string]$Work) {
    $own = Join-Path $installHome 'node\node.exe'
    if (Test-Node $own) { return $own }
    $found = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) {
      $path = & $found.Source -p process.execPath
      $npm = Join-Path (Split-Path $path) 'npm.cmd'
      if ((Test-Node $path) -and (Test-Path -LiteralPath $npm)) { return $path }
    }
    Install-Node $Work
    $own
  }

  function Build-App([string]$Work, [string]$Node) {
    $source = Join-Path $Work 'source'
    $tools = Join-Path $Work 'tools'
    $app = Join-Path $Work 'app'
    $store = Join-Path $Work 'store'
    New-Item -ItemType Directory $source, $tools | Out-Null
    $zip = Join-Path $Work 'source.zip'
    Invoke-WebRequest -UseBasicParsing "$sourceUrl/$ref" -OutFile $zip
    Invoke-Tool $tar @('-xf', $zip, '-C', $source, '--strip-components', '1')
    $log = Join-Path $Work 'build.log'
    $npm = Join-Path (Split-Path $Node) 'npm.cmd'
    Invoke-Logged $npm @('install', '--prefix', $tools, '--no-audit', '--no-fund', "pnpm@$pnpmVersion") $log
    $pnpm = Join-Path $tools 'node_modules\.bin\pnpm.cmd'
    $previousCi = $env:CI
    try {
      $env:CI = '1'
      Invoke-Logged $pnpm @('--dir', $source, 'install', '--frozen-lockfile', '--filter', 'probevia-monorepo', '--filter', 'probevia...', '--store-dir', $store) $log
      Invoke-Logged $pnpm @('--dir', $source, '--filter', 'probevia...', 'run', 'build') $log
      Invoke-Logged $pnpm @('--dir', $source, '--filter', 'probevia', 'deploy', '--prod', '--legacy', '--store-dir', $store, $app) $log
    } finally {
      $env:CI = $previousCi
    }
    $target = Join-Path $installHome 'app'
    Remove-Installed $target
    [IO.Directory]::Move($app, $target)
  }

  function Write-Command([string]$Node) {
    New-Item -ItemType Directory -Force $bin | Out-Null
    $main = Join-Path $installHome 'app\dist\main.js'
    $lines = [string[]]('@echo off', "`"$Node`" `"$main`" %*")
    [IO.File]::WriteAllLines((Join-Path $bin 'probevia.cmd'), $lines, [Text.Encoding]::Default)
  }

  function Set-UserPath([bool]$Add) {
    $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
    try {
      $current = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
      $others = @($current -split ';' | Where-Object { $_ -and $_ -ne $bin })
      $entries = if ($Add) { @($bin) + $others } else { $others }
      $updated = $entries -join ';'
      if ($updated -eq $current) { return }
      $key.SetValue('Path', $updated, 'ExpandString')
    } finally {
      $key.Close()
    }
    [Environment]::SetEnvironmentVariable('PROBEVIA_PATH_CHANGED', $null, 'User')
  }

  if ($Uninstall) {
    if (-not (Test-Path -LiteralPath $mark)) { throw "ไม่พบ Probevia ใน $installHome" }
    foreach ($name in 'app', 'node', 'bin') { Remove-Installed (Join-Path $installHome $name) }
    [IO.File]::Delete($mark)
    if (-not (Get-ChildItem -LiteralPath $installHome -Force)) { [IO.Directory]::Delete($installHome) }
    Set-UserPath $false
    Write-Host 'ถอน Probevia แล้ว'
    Write-Host 'browser ของ Playwright ยังอยู่ เพราะโปรแกรมอื่นอาจใช้ร่วมกัน ลบเองได้ที่ %LOCALAPPDATA%\ms-playwright'
    return
  }

  New-Item -ItemType Directory -Force $installHome | Out-Null
  New-Item -ItemType File -Force $mark | Out-Null
  $work = Join-Path $installHome ('work-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
  New-Item -ItemType Directory $work | Out-Null
  $previousPath = $env:Path
  try {
    Write-Host '1/4 เตรียม Node.js'
    $node = Get-Node $work
    $env:Path = (Split-Path $node) + ';' + $env:Path
    Write-Host "  ใช้ Node.js $(& $node --version) ที่ $node"
    Write-Host "2/4 สร้าง Probevia จาก $ref ใช้เวลาราว 2 ถึง 5 นาที"
    Build-App $work $node
    Write-Host '3/4 เพิ่มคำสั่ง probevia'
    Write-Command $node
    if ($editPath) { Set-UserPath $true }
    $command = Join-Path $bin 'probevia.cmd'
    $browsersInstalled = $true
    if ($browsers -eq 'none') {
      Write-Host '4/4 ข้ามการลง browser'
    } else {
      Write-Host "4/4 ลง browser: $browsers"
      try {
        Invoke-Tool $command (@('install-browsers') + ($browsers -split '\s+'))
      } catch {
        $browsersInstalled = $false
      }
    }
    $version = & $command --version
  } finally {
    $env:Path = $previousPath
    Remove-Installed $work
  }
  if ($editPath -and ($env:Path -split ';') -notcontains $bin) { $env:Path = "$bin;$env:Path" }

  Write-Host ''
  Write-Host "ติดตั้ง Probevia $version ใน $installHome แล้ว"
  Write-Host 'ลองได้เลย: probevia init my-tests'
  Write-Host 'ถอนการติดตั้ง: ดูคำสั่งใน docs/install.md'
  if (-not $browsersInstalled) {
    $retry = if ($browsers -eq 'auto') { 'chromium' } else { $browsers }
    Write-Host ''
    throw "แต่ลง browser ไม่สำเร็จ ดูข้อความด้านบน test จึงยัง run ไม่ได้ ลง Chrome หรือ Edge หรือ run อีกครั้ง: probevia install-browsers $retry"
  }
} -Uninstall $Uninstall.IsPresent
