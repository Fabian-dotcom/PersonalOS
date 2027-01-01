# Sync + Build für die Android-APK (Weg A).
# Kopiert modules/core in die App (EAS kann Junctions nicht packen) und startet den Build.
# Wird von Weg B (Migration nach apps/mobile) abgelöst.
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
Write-Host "Starte EAS-Build (preview, APK) ..."
$previousNoVcs = $env:EAS_NO_VCS
$previousProjectRoot = $env:EAS_PROJECT_ROOT
$buildExitCode = 0
try {
    $env:EAS_NO_VCS = '1'
    $env:EAS_PROJECT_ROOT = $projectRoot
    Push-Location $projectRoot
    try {
        npx.cmd eas-cli@latest build --platform android --profile preview
        $buildExitCode = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }
}
finally {
    if ($null -eq $previousNoVcs) {
        Remove-Item Env:EAS_NO_VCS -ErrorAction SilentlyContinue
    } else {
        $env:EAS_NO_VCS = $previousNoVcs
    }
    if ($null -eq $previousProjectRoot) {
        Remove-Item Env:EAS_PROJECT_ROOT -ErrorAction SilentlyContinue
    } else {
        $env:EAS_PROJECT_ROOT = $previousProjectRoot
    }
}
if ($buildExitCode -ne 0) {
    throw "EAS build failed with exit code $buildExitCode."
}
