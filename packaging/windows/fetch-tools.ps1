param(
    [string]$Destination = (Join-Path $PSScriptRoot 'tools'),
    [string]$CacheDir = (Join-Path $PSScriptRoot '.cache')
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$packages = @(
    @{
        Name = 'ffmpeg'
        Url = 'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/ffmpeg-n8.1-latest-win64-gpl-shared-8.1.zip'
        Sha256 = ''
    },
    @{
        Name = 'flac'
        Url = 'https://github.com/xiph/flac/releases/download/1.5.0/flac-1.5.0-win.zip'
        Sha256 = '53f1500f0d6e7c61379d7fee50d4a9f7f504c650009506d9ba015530d76c0dde'
    },
    @{
        Name = 'rsgain'
        Url = 'https://github.com/complexlogic/rsgain/releases/download/v3.8/rsgain-3.8-win64.zip'
        Sha256 = '8923cfe3ac930b7342ceae63839dcb65b450628aa452cb8b0047fd35cb86f640'
    },
    @{
        Name = 'fpcalc'
        Url = 'https://github.com/acoustid/chromaprint/releases/download/v1.6.2/chromaprint-fpcalc-1.6.2-windows-x86_64.zip'
        Sha256 = 'b74369726676670af3ab0eadff45f960cf969fdf4a87a971ba37eaf8d530e874'
    }
)

if (Test-Path $Destination) {
    Remove-Item -Recurse -Force $Destination
}
New-Item -ItemType Directory -Path $Destination | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Destination 'licenses') -Force | Out-Null
New-Item -ItemType Directory -Path $CacheDir -Force | Out-Null

function Get-Package($Package) {
    $file = Join-Path $CacheDir ($Package.Name + '.zip')
    $valid = $false
    if (Test-Path $file) {
        if ([string]::IsNullOrEmpty($Package.Sha256)) {
            $valid = (Get-Item $file).Length -gt 1024
        } else {
            $hash = (Get-FileHash -Algorithm SHA256 -Path $file).Hash.ToLowerInvariant()
            $valid = ($hash -eq $Package.Sha256)
            if (-not $valid) {
                Write-Host "Cached $($Package.Name) checksum mismatch; downloading again."
                Remove-Item -Force $file
            }
        }
    }
    if (-not $valid) {
        Write-Host "Downloading $($Package.Name): $($Package.Url)"
        $ok = $false
        for ($attempt = 1; $attempt -le 3; $attempt++) {
            try {
                Invoke-WebRequest -UseBasicParsing -Uri $Package.Url -OutFile $file -TimeoutSec 600
                $ok = $true
                break
            } catch {
                Write-Warning "Download attempt $attempt failed: $($_.Exception.Message)"
                if (Test-Path $file) { Remove-Item -Force $file }
                Start-Sleep -Seconds (5 * $attempt)
            }
        }
        if (-not $ok) { throw "Could not download $($Package.Name)" }
        if (-not [string]::IsNullOrEmpty($Package.Sha256)) {
            $hash = (Get-FileHash -Algorithm SHA256 -Path $file).Hash.ToLowerInvariant()
            if ($hash -ne $Package.Sha256) {
                throw "Checksum mismatch for $($Package.Name): $hash"
            }
        }
    }
    return $file
}

function Expand-Package($Package) {
    $dir = Join-Path $CacheDir ('extract-' + $Package.Name)
    for ($attempt = 1; $attempt -le 2; $attempt++) {
        $zip = Get-Package $Package
        if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
        New-Item -ItemType Directory -Path $dir | Out-Null
        try {
            Expand-Archive -LiteralPath $zip -DestinationPath $dir -Force
            return $dir
        } catch {
            if ($attempt -eq 2) { throw }
            Write-Warning "Could not extract $($Package.Name); downloading it again."
            Remove-Item -Force $zip
            Remove-Item -Recurse -Force $dir
        }
    }
}

function Copy-Licenses($Root, $Name) {
    $target = Join-Path $Destination ('licenses\' + $Name)
    $files = Get-ChildItem -Path $Root -Recurse -File | Where-Object {
        $_.Name -match '^(LICENSE|COPYING|NOTICE|AUTHORS)' -or $_.Name -like '*LICENSE*'
    }
    $seen = @{}
    foreach ($file in $files) {
        if ($seen.ContainsKey($file.Name.ToLowerInvariant())) { continue }
        $seen[$file.Name.ToLowerInvariant()] = $true
        New-Item -ItemType Directory -Path $target -Force | Out-Null
        Copy-Item -LiteralPath $file.FullName -Destination (Join-Path $target $file.Name) -Force
    }
}

# FFmpeg shared build: ffmpeg.exe, ffprobe.exe and the matching DLLs.
$ffmpeg = $packages | Where-Object { $_.Name -eq 'ffmpeg' }
$ffRoot = Expand-Package $ffmpeg
$ffmpegExe = Get-ChildItem -Path $ffRoot -Recurse -Filter 'ffmpeg.exe' | Select-Object -First 1
if (-not $ffmpegExe) { throw 'ffmpeg.exe not found in archive' }
$ffBin = $ffmpegExe.Directory
Copy-Item -LiteralPath $ffmpegExe.FullName -Destination $Destination -Force
$ffprobeExe = Join-Path $ffBin.FullName 'ffprobe.exe'
if (-not (Test-Path $ffprobeExe)) { throw 'ffprobe.exe not found in FFmpeg archive' }
Copy-Item -LiteralPath $ffprobeExe -Destination $Destination -Force
Get-ChildItem -Path $ffBin.FullName -Filter '*.dll' -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $Destination -Force
}
Copy-Licenses $ffRoot 'ffmpeg'

# FLAC Windows x64 binaries.
$flac = $packages | Where-Object { $_.Name -eq 'flac' }
$flacRoot = Expand-Package $flac
$flacDir = Join-Path $flacRoot 'flac-1.5.0-win\Win64'
if (-not (Test-Path $flacDir)) {
    $flacExe = Get-ChildItem -Path $flacRoot -Recurse -Filter 'flac.exe' | Where-Object { $_.FullName -match 'Win64' } | Select-Object -First 1
    if (-not $flacExe) { throw 'flac.exe (Win64) not found in FLAC archive' }
    $flacDir = $flacExe.Directory.FullName
}
foreach ($name in @('flac.exe', 'libFLAC.dll', 'libFLAC++.dll', 'metaflac.exe')) {
    $source = Join-Path $flacDir $name
    if (Test-Path $source) {
        Copy-Item -LiteralPath $source -Destination $Destination -Force
    }
}
if (-not (Test-Path (Join-Path $Destination 'flac.exe'))) { throw 'flac.exe was not copied' }
Copy-Licenses $flacRoot 'flac'

# rsgain with its runtime DLLs and presets.
$rsgain = $packages | Where-Object { $_.Name -eq 'rsgain' }
$rsgainRoot = Expand-Package $rsgain
$rsgainExe = Get-ChildItem -Path $rsgainRoot -Recurse -Filter 'rsgain.exe' | Select-Object -First 1
if (-not $rsgainExe) { throw 'rsgain.exe not found in archive' }
$rsgainDir = $rsgainExe.Directory
Copy-Item -LiteralPath $rsgainExe.FullName -Destination $Destination -Force
Get-ChildItem -Path $rsgainDir.FullName -Filter '*.dll' -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $Destination -Force
}
$presets = Join-Path $rsgainDir.FullName 'presets'
if (Test-Path $presets) {
    $presetTarget = Join-Path $Destination 'presets'
    New-Item -ItemType Directory -Path $presetTarget -Force | Out-Null
    Copy-Item -Path (Join-Path $presets '*') -Destination $presetTarget -Recurse -Force
}
Copy-Licenses $rsgainRoot 'rsgain'

# Chromaprint fpcalc.
$fpcalc = $packages | Where-Object { $_.Name -eq 'fpcalc' }
$fpcalcRoot = Expand-Package $fpcalc
$fpcalcExe = Get-ChildItem -Path $fpcalcRoot -Recurse -Filter 'fpcalc.exe' | Select-Object -First 1
if (-not $fpcalcExe) { throw 'fpcalc.exe not found in archive' }
Copy-Item -LiteralPath $fpcalcExe.FullName -Destination $Destination -Force
Copy-Licenses $fpcalcRoot 'chromaprint'

foreach ($required in @('ffmpeg.exe', 'ffprobe.exe', 'flac.exe', 'rsgain.exe', 'fpcalc.exe')) {
    $full = Join-Path $Destination $required
    if (-not (Test-Path $full)) { throw "Missing required tool after download: $required" }
}
Write-Host "Bundled tools are ready in $Destination"
Get-ChildItem -Path $Destination -File | Select-Object Name, Length
