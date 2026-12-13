param(
  [switch]$ResetProfile,
  [string]$Url
)

$ErrorActionPreference = "Stop"
$toolDir = $PSScriptRoot
$profileDir = Join-Path $toolDir ".edge-profile"
$downloadDir = Join-Path $env:USERPROFILE "Downloads"
$runtimeDir = Join-Path $toolDir ".runtime"
$guiPort = 8765
$edgePort = 9223

if ($ResetProfile -and (Test-Path -LiteralPath $profileDir)) {
  Remove-Item -LiteralPath $profileDir -Recurse -Force
}

$edgeCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$edge = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $edge) { throw "Microsoft Edge was not found. Install Edge and try again." }
$node = & (Join-Path $toolDir "ensure-node.ps1") -RuntimeDir $runtimeDir

$serverPattern = [regex]::Escape((Join-Path $toolDir "gui-server.js"))
$oldServers = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -match $serverPattern }
foreach ($process in $oldServers) {
  Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
}
if ($oldServers) { Start-Sleep -Milliseconds 300 }

if (-not (Get-Command curl.exe -ErrorAction SilentlyContinue)) {
  throw "curl.exe was not found. Install a current Windows version or Git for Windows, then try again."
}

New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
$profilePattern = [regex]::Escape($profileDir)
$toolProcesses = Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" |
  Where-Object { $_.CommandLine -match $profilePattern }
foreach ($process in $toolProcesses) {
  Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
}
if ($toolProcesses) { Start-Sleep -Seconds 1 }

$serverArgs = @(
  ('"{0}"' -f (Join-Path $toolDir "gui-server.js")),
  "--port", $guiPort,
  "--edge-port", $edgePort,
  "--profile-dir", ('"{0}"' -f $profileDir),
  "--download-dir", ('"{0}"' -f $downloadDir)
)
Start-Process -FilePath $node -ArgumentList $serverArgs -WorkingDirectory $toolDir -WindowStyle Hidden | Out-Null

$deadline = (Get-Date).AddSeconds(10)
$serverReady = $false
while ((Get-Date) -lt $deadline) {
  try { Invoke-WebRequest -Uri "http://127.0.0.1:$guiPort/" -UseBasicParsing -TimeoutSec 1 | Out-Null; $serverReady = $true; break } catch { Start-Sleep -Milliseconds 250 }
}
if (-not $serverReady) { throw "The local server did not start. Check Node.js and port $guiPort." }

$edgeArguments = @(
  ('--user-data-dir="{0}"' -f $profileDir),
  "--profile-directory=Default",
  "--remote-debugging-port=$edgePort",
  "--no-first-run",
  "--no-default-browser-check",
  "http://127.0.0.1:$guiPort/"
)
$edgeProcess = Start-Process -FilePath $edge -ArgumentList $edgeArguments -PassThru
try {
  $edgePayload = @{ pid = $edgeProcess.Id } | ConvertTo-Json -Compress
  Invoke-WebRequest -Uri "http://127.0.0.1:$guiPort/api/edge" -Method Post -ContentType "application/json" -Body $edgePayload -UseBasicParsing | Out-Null
} catch { Write-Host "Could not register the Edge process for cleanup." -ForegroundColor Yellow }

if ($Url) {
  $payload = @{ urls = @($Url) } | ConvertTo-Json -Compress
  try {
    Invoke-WebRequest -Uri "http://127.0.0.1:$guiPort/api/enqueue" -Method Post -ContentType "application/json" -Body $payload -UseBasicParsing | Out-Null
  } catch { Write-Host "Could not enqueue URL: $($_.Exception.Message)" -ForegroundColor Red }
}

Write-Host "GUI ready: http://127.0.0.1:$guiPort" -ForegroundColor Green
