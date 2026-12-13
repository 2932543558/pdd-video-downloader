$ErrorActionPreference = "Stop"
$source = $PSScriptRoot
$parent = Split-Path -Parent $source
$name = Split-Path -Leaf $source
$staging = Join-Path ([System.IO.Path]::GetTempPath()) "pdd-video-downloader-$([guid]::NewGuid().ToString('N'))"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$archive = Join-Path $parent "$name-distribution-$stamp.zip"

New-Item -ItemType Directory -Path $staging | Out-Null

$files = @(
  "run.bat",
  "run.ps1",
  "ensure-node.ps1",
  "gui-server.js",
  "gui.html",
  "gui.css",
  "gui.js",
  "README.md",
  "LICENSE",
  "CHANGELOG.md"
)
foreach ($file in $files) {
  Copy-Item -LiteralPath (Join-Path $source $file) -Destination (Join-Path $staging $file)
}

try {
  Compress-Archive -Path (Join-Path $staging "*") -DestinationPath $archive -CompressionLevel Optimal
} finally {
  Remove-Item -LiteralPath $staging -Recurse -Force
}
Write-Host "Created: $archive" -ForegroundColor Green
