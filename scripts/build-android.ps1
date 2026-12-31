# Sync + Build für die Android-APK (Weg A).
# Kopiert modules/core in die App (EAS kann Junctions nicht packen) und startet den Build.
# Wird von Weg B (Migration nach apps/mobile) abgelöst.
Write-Host "Sync modules/core -> reference/AthletOS/modules ..."
Copy-Item modules\core reference\AthletOS\modules\core -Recurse -Force
Write-Host "Starte EAS-Build (preview, APK) ..."
Set-Location reference\AthletOS
npx eas-cli build --platform android --profile preview
