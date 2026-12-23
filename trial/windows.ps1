New-Item -ItemType Directory -Force trial-out | Out-Null
$repo = (Get-Location).Path
Start-Process node -ArgumentList 'examples/demo-shop/server.mjs' -WindowStyle Hidden
Start-Sleep 2
$cmd = "cd '$repo'; `$env:CI=''; node packages/cli/dist/main.js run examples/demo-shop/failing --config examples/demo-shop/probevia.config.yaml --timeout 2s"
Set-Content -Path "$env:TEMP\show.ps1" -Value $cmd -Encoding utf8BOM
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Shot($name) {
  Start-Sleep 15
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $small = New-Object System.Drawing.Bitmap $bmp, ([int]($b.Width)), ([int]($b.Height))
  $ms = New-Object System.IO.MemoryStream
  $small.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $b64 = [Convert]::ToBase64String($ms.ToArray())
  for ($i = 0; $i -lt $b64.Length; $i += 4000) { Write-Output "IMG $name $($b64.Substring($i, [Math]::Min(4000, $b64.Length - $i)))" }
}
$p = Start-Process powershell -PassThru -WindowStyle Maximized -ArgumentList '-NoExit','-ExecutionPolicy','Bypass','-File',"$env:TEMP\show.ps1"
Shot 'powershell'
Stop-Process -Id $p.Id -ErrorAction SilentlyContinue
$wt = Get-Command wt.exe -ErrorAction SilentlyContinue
if ($wt) {
  Start-Process wt.exe -ArgumentList '-M','powershell','-NoExit','-ExecutionPolicy','Bypass','-File',"$env:TEMP\show.ps1"
  Shot 'windows-terminal'
} else { Write-Output 'NO WINDOWS TERMINAL' }
exit 0
