param(
  [Parameter(Mandatory = $true)]
  [string]$RuntimeDir
)

$ErrorActionPreference = "Stop"

function Get-NodeMajor([string]$Path) {
  try {
    $version = (& $Path --version 2>$null).Trim()
    if ($version -match "^v(\d+)") { return [int]$matches[1] }
  } catch {}
  return 0
}

$systemNode = Get-Command node.exe -ErrorAction SilentlyContinue
if ($systemNode -and (Get-NodeMajor $systemNode.Source) -ge 22) {
  Write-Output $systemNode.Source
  exit 0
}

# Reuse any previously downloaded portable runtime. Do not query the network
# or replace it just because a newer Node.js patch release exists.
if (Test-Path -LiteralPath $RuntimeDir) {
  $localNode = Get-ChildItem -LiteralPath $RuntimeDir -Filter "node.exe" -File -Recurse -ErrorAction SilentlyContinue |
    Where-Object { (Get-NodeMajor $_.FullName) -ge 22 } |
    Sort-Object FullName -Descending |
    Select-Object -First 1
  if ($localNode) {
    Write-Output $localNode.FullName
    exit 0
  }
}

Write-Host "Node.js 22+ not found. Downloading the official portable runtime..." -ForegroundColor Yellow
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$releases = Invoke-RestMethod -Uri "https://nodejs.org/dist/index.json" -UseBasicParsing
$release = $releases | Where-Object {
  $_.lts -and ([int](($_.version -replace "^v", "").Split('.')[0]) -ge 22)
} | Select-Object -First 1
if (-not $release) { throw "Could not find a Node.js 22+ LTS release." }

$arch = if ([Environment]::Is64BitOperatingSystem) { "x64" } else { "x86" }
$version = $release.version
$runtimePath = Join-Path $RuntimeDir "node-$version-win-$arch"
$nodePath = Join-Path $runtimePath "node.exe"
if (-not (Test-Path -LiteralPath $nodePath)) {
  $tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) "pdd-node-$([guid]::NewGuid().ToString('N'))"
  $zipPath = Join-Path $tempRoot "node.zip"
  $extractPath = Join-Path $tempRoot "extract"
  New-Item -ItemType Directory -Path $extractPath -Force | Out-Null
  try {
    $downloadUrl = "https://nodejs.org/dist/$version/node-$version-win-$arch.zip"
    Invoke-WebRequest -Uri $downloadUrl -OutFile $zipPath -UseBasicParsing
    Expand-Archive -LiteralPath $zipPath -DestinationPath $extractPath -Force
    $unpacked = Join-Path $extractPath "node-$version-win-$arch"
    New-Item -ItemType Directory -Path $RuntimeDir -Force | Out-Null
    Move-Item -LiteralPath $unpacked -Destination $runtimePath -Force
  } finally {
    if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
  }
}

if (-not (Test-Path -LiteralPath $nodePath)) { throw "Node.js runtime download failed." }
Write-Output $nodePath
