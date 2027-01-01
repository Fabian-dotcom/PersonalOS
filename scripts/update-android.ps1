# OTA-Update für die installierte APK (KEIN neuer Build nötig).
# Lädt JS/Assets über EAS Update in den Kanal "preview" hoch.
# Voraussetzung: Die installierte APK wurde mit dem Profil "preview" gebaut
# (gleicher Runtime-Version "1.0.0").
#
# Aufruf (vom LifeOS-Root):
#   .\scripts\update-android.ps1 "Kurzbeschreibung der Änderung"
#
# Hinweis: Native Änderungen (neue Module, Icons, Widget, Health Connect)
# brauchen weiterhin einen neuen Build (.\scripts\build-android.ps1).

param(
  [Parameter(Position = 0)]
  [string]$Message = "PersonalOS update"
)

$repoRoot = Split-Path -Parent $PSScriptRoot
$projectRoot = Join-Path $repoRoot 'reference\AthletOS'

Write-Host "Sync modules/core -> reference/AthletOS/modules ..."
$sourceCore = Join-Path $repoRoot 'modules\core'
$targetCore = Join-Path $projectRoot 'modules\core'
New-Item -ItemType Directory -Path $targetCore -Force | Out-Null
Get-ChildItem -LiteralPath $sourceCore | Copy-Item -Destination $targetCore -Recurse -Force
$sourceRegistry = Join-Path $repoRoot 'registry\registry.json'
$targetRegistry = Join-Path $projectRoot 'src\data\registry.json'
New-Item -ItemType Directory -Path (Split-Path -Parent $targetRegistry) -Force | Out-Null
Copy-Item -LiteralPath $sourceRegistry -Destination $targetRegistry -Force

Write-Host "Starte EAS Update (Kanal preview) ..."
$previousNoVcs = $env:EAS_NO_VCS
$previousProjectRoot = $env:EAS_PROJECT_ROOT
$exitCode = 0
try {
  $env:EAS_NO_VCS = '1'
  $env:EAS_PROJECT_ROOT = $projectRoot
  Push-Location $projectRoot
  try {
    npx.cmd eas-cli@latest update --platform android --channel preview --message $Message
    $exitCode = $LASTEXITCODE
  }
  finally {
    Pop-Location
  }
}
finally {
  if ($null -eq $previousNoVcs) { Remove-Item Env:EAS_NO_VCS -ErrorAction SilentlyContinue } else { $env:EAS_NO_VCS = $previousNoVcs }
  if ($null -eq $previousProjectRoot) { Remove-Item Env:EAS_PROJECT_ROOT -ErrorAction SilentlyContinue } else { $env:EAS_PROJECT_ROOT = $previousProjectRoot }
}
if ($exitCode -ne 0) {
  throw "EAS update failed with exit code $exitCode."
}
Write-Host "Update veröffentlicht. Die App prüft beim Start automatisch – oder in Mehr → Update → Nach Update suchen."
