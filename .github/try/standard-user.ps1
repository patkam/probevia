$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory C:\trial | Out-Null
icacls C:\trial /grant 'Users:(OI)(CI)M' | Out-Null
Copy-Item examples/quick-start/tests/first.probe.yaml C:\trial
@"
`$env:LOCALAPPDATA = [Environment]::GetFolderPath('LocalApplicationData')
`$env:USERPROFILE = [Environment]::GetFolderPath('UserProfile')
`$env:APPDATA = [Environment]::GetFolderPath('ApplicationData')
`$env:TEMP = "`$env:LOCALAPPDATA\Temp"; `$env:TMP = `$env:TEMP
`$env:Path = "`$env:SystemRoot\System32;`$env:SystemRoot;`$env:SystemRoot\System32\WindowsPowerShell\v1.0"
`$env:PROBEVIA_REF = '$env:SHA'
whoami
"admin: " + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')
irm https://raw.githubusercontent.com/patkam/probevia/$env:SHA/install.ps1 | iex
Set-Location C:\trial
probevia init my-tests --url https://demo.playwright.dev
Set-Location my-tests
Copy-Item C:\trial\first.probe.yaml tests
probevia run tests/first.probe.yaml
"RESULT exit `$LASTEXITCODE"
"@ | Set-Content -Encoding UTF8 C:\trial\run.ps1
$password = ConvertTo-SecureString ('T1!' + [Guid]::NewGuid()) -AsPlainText -Force
New-LocalUser trial -Password $password | Out-Null
Add-LocalGroupMember Users trial -ErrorAction SilentlyContinue
$who = New-Object Management.Automation.PSCredential 'trial', $password
$process = Start-Process powershell -Credential $who -LoadUserProfile -WorkingDirectory C:\trial -PassThru -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -Command "& C:\trial\run.ps1 *> C:\trial\log.txt"'
Get-Content C:\trial\log.txt | Where-Object { $_ -notmatch 'MiB' }
if (-not (Select-String 'RESULT exit 0' C:\trial\log.txt)) { exit 1 }
