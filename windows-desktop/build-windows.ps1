# Build the Windows installer (NSIS) for WorkBuddy Gateway.
#
# Requirements on the build machine:
#   - Windows 10/11 x64
#   - Node.js 22+ and npm
#   - Python 3.9+ on PATH (only used to download the PyYAML wheel)
#   - A portable Windows x64 Python 3.12 runtime directory (contains python.exe,
#     DLLs\ and Lib\) passed with -PythonRuntime
#
# Typical use from the repository root:
#   powershell -ExecutionPolicy Bypass -File .\windows-desktop\build-windows.ps1 `
#       -PythonRuntime "D:\path\to\python-runtime"

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$PythonRuntime,

    [string]$PyYamlWheelDir = "",

    [switch]$SkipNpmInstall
)

$ErrorActionPreference = "Stop"

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $here
$gatewayDir = Join-Path $here "gateway"
$runtimeSrc = (Resolve-Path -LiteralPath $PythonRuntime).Path
$runtimeExe = Join-Path $runtimeSrc "python.exe"

if (-not (Test-Path -LiteralPath $runtimeExe -PathType Leaf)) {
    throw "PythonRuntime must contain python.exe: $runtimeSrc"
}
if (-not (Test-Path -LiteralPath (Join-Path $runtimeSrc "Lib") -PathType Container) -or
    -not (Test-Path -LiteralPath (Join-Path $runtimeSrc "DLLs") -PathType Container)) {
    throw "PythonRuntime must be a full portable Python 3.12 directory containing Lib\ and DLLs\: $runtimeSrc"
}

$ver = & $runtimeExe -c "import sys; print('%d.%d' % sys.version_info[:2])"
if ($LASTEXITCODE -ne 0 -or $ver.Trim() -ne "3.12") {
    throw "PythonRuntime must be Python 3.12 x64 (got $ver)"
}

# ---------------------------------------------------------------------------
# 1) Stage the clean gateway source (tracked files only when in a Git checkout)
# ---------------------------------------------------------------------------
if (Test-Path -LiteralPath $gatewayDir) {
    Remove-Item -LiteralPath $gatewayDir -Recurse -Force
}
New-Item -ItemType Directory -Path $gatewayDir | Out-Null

function Copy-Relative($relative) {
    $src = Join-Path $repoRoot $relative
    if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { return }
    $dst = Join-Path $gatewayDir $relative
    $parent = Split-Path -Parent $dst
    if (-not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    Copy-Item -LiteralPath $src -Destination $dst -Force
}

if (Test-Path -LiteralPath (Join-Path $repoRoot ".git")) {
    $tracked = & git -C $repoRoot ls-files --cached
    if ($LASTEXITCODE -ne 0) { throw "git ls-files failed" }
    foreach ($relative in $tracked) {
        if ($relative -like "windows-desktop/*") { continue }
        Copy-Relative $relative
    }
} else {
    # Fallback for a source ZIP without .git: copy source files and skip build
    # output, caches and runtime data directories.
    $skip = @(".git", "windows-desktop", "dist-windows", "python", "node_modules",
              "__pycache__", "accounts", "usage", "catalog", "subbridge-data")
    Get-ChildItem -LiteralPath $repoRoot -Force | Where-Object {
        $_.Name -notin $skip
    } | ForEach-Object {
        $src = $_.FullName
        $dst = Join-Path $gatewayDir $_.Name
        Copy-Item -LiteralPath $src -Destination $dst -Recurse -Force
    }
}

# ---------------------------------------------------------------------------
# 2) Embed the portable Python runtime and PyYAML
# ---------------------------------------------------------------------------
$runtimeDst = Join-Path $gatewayDir "python"
Copy-Item -LiteralPath $runtimeSrc -Destination $runtimeDst -Recurse -Force

$sitePackages = Join-Path $runtimeDst "Lib\site-packages"
if (-not (Test-Path -LiteralPath $sitePackages)) {
    New-Item -ItemType Directory -Path $sitePackages -Force | Out-Null
}

$stagedPython = Join-Path $runtimeDst "python.exe"
$hasYaml = & $stagedPython -c "import yaml" 2>$null
$yamlExit = $LASTEXITCODE

if ($yamlExit -ne 0) {
    $wheelDir = $PyYamlWheelDir
    if (-not $wheelDir) {
        $wheelDir = Join-Path $here ".build\pyyaml-wheels"
        New-Item -ItemType Directory -Path $wheelDir -Force | Out-Null
        Write-Host "[build] downloading PyYAML wheel for CPython 3.12 win_amd64 ..."
        $pip = Get-Command python -ErrorAction SilentlyContinue
        if (-not $pip) { throw "System Python (with pip) not found on PATH; or pass -PyYamlWheelDir" }
        & python -m pip download PyYAML --only-binary=:all: --no-deps `
            --platform win_amd64 --python-version 312 --implementation cp --abi cp312 `
            -d $wheelDir
        if ($LASTEXITCODE -ne 0) { throw "Failed to download PyYAML wheel" }
    }
    $wheel = Get-ChildItem -LiteralPath $wheelDir -Filter "*yaml*.whl" -File |
        Select-Object -First 1
    if (-not $wheel) { throw "No PyYAML wheel (*.whl) found in $wheelDir" }
    Write-Host "[build] extracting $($wheel.Name) into runtime site-packages ..."
    & $stagedPython -c "import zipfile, sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" `
        $wheel.FullName $sitePackages
    if ($LASTEXITCODE -ne 0) { throw "Failed to extract PyYAML wheel" }
}

& $stagedPython -c "import ssl, sqlite3, yaml; print('runtime ok:', yaml.__version__)"
if ($LASTEXITCODE -ne 0) { throw "Bundled runtime check failed" }

# ---------------------------------------------------------------------------
# 3) Build with npm + electron-builder
# ---------------------------------------------------------------------------
Set-Location -LiteralPath $here

if (-not $env:ELECTRON_MIRROR) {
    $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
}
if (-not $env:ELECTRON_BUILDER_BINARIES_MIRROR) {
    $env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
}
if (-not $env:CSC_IDENTITY_AUTO_DISCOVERY) {
    $env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
}

if (-not $SkipNpmInstall) {
    Write-Host "[build] npm install ..."
    & npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
}

Write-Host "[build] electron-builder ..."
& npm run dist
if ($LASTEXITCODE -ne 0) { throw "electron-builder failed" }

$artifact = Get-ChildItem -LiteralPath (Join-Path $here "dist") -Filter "*.exe" -File |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $artifact) { throw "No installer exe found under $(Join-Path $here 'dist')" }
$hash = (Get-FileHash -LiteralPath $artifact.FullName -Algorithm SHA256).Hash
Write-Host ""
Write-Host "Installer: $($artifact.FullName)"
Write-Host "Size     : $($artifact.Length) bytes"
Write-Host "SHA-256  : $hash"
