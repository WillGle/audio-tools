param(
    [string]$Version = '',
    [switch]$SkipTools,
    [switch]$SkipInstaller,
    [string]$InnoSetupPath = ''
)

$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $Root

if ([string]::IsNullOrEmpty($Version)) {
    $text = Get-Content -Raw -Encoding UTF8 (Join-Path $Root 'app.py')
    if ($text -match "APP_VERSION\s*=\s*'([^']+)'") {
        $Version = $Matches[1]
    } else {
        throw 'Could not determine APP_VERSION from app.py'
    }
}
if ($Version.StartsWith('v')) { $Version = $Version.Substring(1) }
if ($Version -notmatch '^\d+\.\d+\.\d+$') {
    throw "Installer version must look like x.y.z, got: $Version"
}

$toolsDir = Join-Path $PSScriptRoot 'tools'
if (-not $SkipTools) {
    & (Join-Path $PSScriptRoot 'fetch-tools.ps1') -Destination $toolsDir
    if ($LASTEXITCODE -ne 0) { throw 'fetch-tools.ps1 failed' }
}
foreach ($tool in @('ffmpeg.exe', 'ffprobe.exe', 'flac.exe')) {
    if (-not (Test-Path (Join-Path $toolsDir $tool))) {
        throw "Missing bundled tool: $tool. Run fetch-tools.ps1 first."
    }
}

$buildRoot = Join-Path $Root 'build\windows'
$distDir = Join-Path $buildRoot 'dist'
$workDir = Join-Path $buildRoot 'work'
$outDir = Join-Path $buildRoot 'installer'

& python -m PyInstaller --version | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'PyInstaller is not installed. Run: python -m pip install pyinstaller'
}

& python -m PyInstaller --noconfirm --clean --distpath $distDir --workpath $workDir (Join-Path $PSScriptRoot 'AudioTools.spec')
if ($LASTEXITCODE -ne 0) { throw 'PyInstaller build failed' }

$appDir = Join-Path $distDir 'AudioTools'
$exe = Join-Path $appDir 'AudioTools.exe'
if (-not (Test-Path $exe)) { throw "Built executable not found: $exe" }

if (-not $SkipInstaller) {
    if ([string]::IsNullOrEmpty($InnoSetupPath)) {
        $candidates = @(
            'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
            'C:\Program Files\Inno Setup 6\ISCC.exe',
            'C:\Program Files (x86)\Inno Setup 5\ISCC.exe'
        )
        foreach ($candidate in $candidates) {
            if (Test-Path $candidate) { $InnoSetupPath = $candidate; break }
        }
        if ([string]::IsNullOrEmpty($InnoSetupPath)) {
            $cmd = Get-Command iscc.exe -ErrorAction SilentlyContinue
            if ($cmd) { $InnoSetupPath = $cmd.Source }
        }
    }
    if ([string]::IsNullOrEmpty($InnoSetupPath) -or -not (Test-Path $InnoSetupPath)) {
        throw 'ISCC.exe not found. Install Inno Setup 6 or pass -InnoSetupPath.'
    }
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
    $sourceArg = $appDir.Replace('\', '/')
    $outArg = $outDir.Replace('\', '/')
    & $InnoSetupPath "/DAppVersion=$Version" "/DSourceDir=$sourceArg" "/DOutputDir=$outArg" (Join-Path $PSScriptRoot 'AudioTools.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Inno Setup build failed' }
    $installer = Join-Path $outDir "AudioTools-Setup-$Version.exe"
    if (-not (Test-Path $installer)) { throw "Installer not found: $installer" }
    $hash = (Get-FileHash -Algorithm SHA256 -Path $installer).Hash.ToLowerInvariant()
    Set-Content -Encoding ASCII -Path ($installer + '.sha256') -Value "$hash  AudioTools-Setup-$Version.exe"
    Write-Host "Installer: $installer"
    Write-Host "SHA-256:   $hash"
}
