<#
.SYNOPSIS
    DSphere CLI installer for Windows (PowerShell 5+).
.DESCRIPTION
    Installs Node.js if needed, installs dsphere-cli + QMD CLI dependency via npm, and runs dsphere setup.
.PARAMETER Version
    npm version or dist-tag to install (default: latest).
.PARAMETER NoSetup
    Skip running "dsphere setup" after install.
.PARAMETER DryRun
    Print actions without executing.
.EXAMPLE
    powershell -c "irm https://dsphere.ai/install.ps1 | iex"
.EXAMPLE
    & ([scriptblock]::Create((irm https://dsphere.ai/install.ps1))) -DryRun -NoSetup
#>
param(
    [string]$Version = "latest",
    [switch]$NoSetup,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

function Write-Step($msg)  { Write-Host "`n[dsphere] $msg" -ForegroundColor Cyan }
function Write-Ok($msg)    { Write-Host "  [OK] $msg" -ForegroundColor Green }
function Write-Warn($msg)  { Write-Host "  [WARN] $msg" -ForegroundColor Yellow }
function Write-Err($msg)   { Write-Host "  [ERROR] $msg" -ForegroundColor Red }

function Test-Command($cmd) {
    try { Get-Command $cmd -ErrorAction Stop | Out-Null; return $true }
    catch { return $false }
}

function Get-NodeMajor {
    try {
        $ver = & node --version 2>$null
        if ($ver -match 'v(\d+)') { return [int]$Matches[1] }
    } catch {}
    return 0
}

function Install-NodeJs {
    Write-Step "Node.js 20+ is required but not found. Attempting install..."

    if (Test-Command "winget") {
        Write-Host "  Installing via winget..."
        if (-not $DryRun) {
            & winget install OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements 2>&1 | Out-Null
            $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
            if ((Get-NodeMajor) -ge 20) { Write-Ok "Node.js installed via winget."; return $true }
        } else { Write-Host "  [DRY-RUN] winget install OpenJS.NodeJS.LTS"; return $true }
    }

    if (Test-Command "choco") {
        Write-Host "  Installing via Chocolatey..."
        if (-not $DryRun) {
            & choco install nodejs-lts -y 2>&1 | Out-Null
            $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
            if ((Get-NodeMajor) -ge 20) { Write-Ok "Node.js installed via Chocolatey."; return $true }
        } else { Write-Host "  [DRY-RUN] choco install nodejs-lts -y"; return $true }
    }

    if (Test-Command "scoop") {
        Write-Host "  Installing via Scoop..."
        if (-not $DryRun) {
            & scoop install nodejs-lts 2>&1 | Out-Null
            if ((Get-NodeMajor) -ge 20) { Write-Ok "Node.js installed via Scoop."; return $true }
        } else { Write-Host "  [DRY-RUN] scoop install nodejs-lts"; return $true }
    }

    Write-Err "Could not install Node.js automatically."
    Write-Host "  Please install Node.js 20+ manually from: https://nodejs.org/"
    return $false
}

function Install-Git {
    Write-Step "Git is required but not found. Attempting install..."

    if (Test-Command "winget") {
        Write-Host "  Installing via winget..."
        if (-not $DryRun) {
            & winget install Git.Git --accept-source-agreements --accept-package-agreements 2>&1 | Out-Null
            $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
            if (Test-Command "git") { Write-Ok "Git installed via winget."; return $true }
        } else { Write-Host "  [DRY-RUN] winget install Git.Git"; return $true }
    }

    Write-Err "Could not install Git automatically."
    Write-Host "  Please install Git from: https://git-scm.com/download/win"
    return $false
}

function Install-Qmd {
    Write-Step "Installing QMD dependency (@tobilu/qmd)..."
    $nodeMajor = Get-NodeMajor
    if ($nodeMajor -gt 0 -and $nodeMajor -lt 22) {
        Write-Warn "Node.js 22+ is recommended for QMD. Current major version: $nodeMajor"
    }

    if (-not $DryRun) {
        & npm install -g "@tobilu/qmd" 2>&1
        if ($LASTEXITCODE -ne 0) {
            Write-Err "Failed to install @tobilu/qmd (exit code $LASTEXITCODE)."
            return $false
        }

        & npm ls -g "@tobilu/qmd" --depth=0 2>$null | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-Err "QMD dependency appears missing after install."
            return $false
        }
        Write-Ok "QMD dependency installed."
    } else {
        Write-Host "  [DRY-RUN] npm install -g @tobilu/qmd"
    }
    return $true
}

function Add-ToPath($dir) {
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    if ($userPath -notlike "*$dir*") {
        [System.Environment]::SetEnvironmentVariable("Path", "$userPath;$dir", "User")
        $env:Path = "$env:Path;$dir"
        Write-Ok "Added $dir to user PATH."
    }
}

# ── Main ──

Write-Host ""
Write-Host "  DSphere CLI Installer" -ForegroundColor Cyan
Write-Host "  =====================" -ForegroundColor Cyan
Write-Host ""

if ($DryRun) { Write-Warn "Dry-run mode enabled. No changes will be made." }

# 1. Check Node.js
Write-Step "Checking Node.js..."
$nodeMajor = Get-NodeMajor
if ($nodeMajor -ge 20) {
    $nodeVer = & node --version 2>$null
    Write-Ok "Node.js $nodeVer found."
} else {
    if (-not (Install-NodeJs)) { exit 1 }
}

# 2. Check Git
Write-Step "Checking Git..."
if (Test-Command "git") {
    $gitVer = & git --version 2>$null
    Write-Ok "$gitVer"
} else {
    if (-not (Install-Git)) { exit 1 }
}

# 3. Install dsphere-cli
Write-Step "Installing dsphere-cli@$Version..."
if (-not $DryRun) {
    & npm install -g "dsphere-cli@$Version" 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Err "npm install failed (exit code $LASTEXITCODE)."
        exit 1
    }
    Write-Ok "dsphere-cli installed."
} else {
    Write-Host "  [DRY-RUN] npm install -g dsphere-cli@$Version"
}

# 4. Verify dsphere is on PATH
if (-not $DryRun) {
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
    if (-not (Test-Command "dsphere")) {
        Write-Warn "'dsphere' not found on PATH. Attempting PATH fix..."
        try {
            $npmPrefix = (& npm config get prefix 2>$null).Trim()
            if ($npmPrefix -and (Test-Path $npmPrefix)) {
                Add-ToPath $npmPrefix
            }
        } catch {}
        if (-not (Test-Command "dsphere")) {
            Write-Warn "'dsphere' still not on PATH. You may need to reopen your terminal."
            Write-Host "  Run: npm config get prefix"
            Write-Host "  Then add that directory to your PATH."
        }
    }
}

# 5. Install QMD dependency
if (-not (Install-Qmd)) { exit 1 }

# 6. Run dsphere setup
if (-not $NoSetup -and -not $DryRun) {
    Write-Step "Running dsphere setup..."
    & dsphere setup 2>&1
} elseif ($DryRun) {
    Write-Host "  [DRY-RUN] dsphere setup"
} else {
    Write-Warn "Skipping setup (--NoSetup). Run 'dsphere setup' manually later."
}

# 7. Run dsphere doctor
if (-not $DryRun) {
    Write-Step "Running dsphere doctor..."
    & dsphere doctor 2>&1
} else {
    Write-Host "  [DRY-RUN] dsphere doctor"
}

Write-Host ""
Write-Host "  Installation complete!" -ForegroundColor Green
Write-Host "  Run 'dsphere help' to get started." -ForegroundColor Cyan
Write-Host ""
