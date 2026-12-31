# Konvertiert die generierten JPEG-Icons in echte PNGs (EAS/prebuild braucht PNG).
Add-Type -AssemblyName System.Drawing
$assets = "reference\AthletOS\assets"
foreach ($name in @("icon", "android-icon-foreground", "android-icon-background", "favicon")) {
    $src = Join-Path $assets "$name.png"
    if (Test-Path $src) {
        $bytes = [System.IO.File]::ReadAllBytes($src)
        if ($bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) {   # JPEG-Magic
            $img = [System.Drawing.Image]::FromFile((Resolve-Path $src))
            $tmp = Join-Path $assets "$name.real.png"
            $img.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
            $img.Dispose()
            Move-Item $tmp $src -Force
            Write-Host "$name.png: JPEG -> echtes PNG konvertiert"
        } else {
            Write-Host "$name.png: bereits PNG"
        }
    } else {
        Write-Host "$name.png: FEHLT"
    }
}
