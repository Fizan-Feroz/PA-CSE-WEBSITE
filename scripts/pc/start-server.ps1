param(
    [string]$RepoDir = "",
    [string]$DataDir = "",
    [string]$DistDir = "",
    [int]$Port = 8787,
    [string]$ListenHost = "127.0.0.1",
    [string]$NodeExe = "",
    [string]$LogFile = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Resolve-NodeExe {
    param([string]$ExplicitPath)

    if (-not [string]::IsNullOrWhiteSpace($ExplicitPath)) {
        if (-not (Test-Path -LiteralPath $ExplicitPath)) {
            throw "Node executable not found at: $ExplicitPath"
        }
        return (Resolve-Path -LiteralPath $ExplicitPath).Path
    }

    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($null -ne $cmd) {
        return $cmd.Source
    }

    if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
        $defaultNode = Join-Path (Join-Path $env:ProgramFiles "nodejs") "node.exe"
        if (Test-Path -LiteralPath $defaultNode) {
            return $defaultNode
        }
    }

    throw "Could not find node.exe. Install Node.js 20+ or pass -NodeExe <path>."
}

try {
    if ([string]::IsNullOrWhiteSpace($RepoDir)) {
        $RepoDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..\..")).Path
    }
    else {
        $RepoDir = (Resolve-Path -LiteralPath $RepoDir).Path
    }

    $serverEntry = Join-Path (Join-Path $RepoDir "server") "index.mjs"
    if (-not (Test-Path -LiteralPath $serverEntry)) {
        throw "Server entrypoint not found at: $serverEntry"
    }

    if (($Port -lt 1) -or ($Port -gt 65535)) {
        throw "Port must be between 1 and 65535."
    }

    $envPath = Join-Path $RepoDir ".env"
    if (-not (Test-Path -LiteralPath $envPath)) {
        Write-Warning "[WARN] .env file not found in $RepoDir. Ensure environment variables are set."
    }

    $resolvedNode = Resolve-NodeExe -ExplicitPath $NodeExe

    $env:PORT = [string]$Port
    if (-not [string]::IsNullOrWhiteSpace($ListenHost)) {
        $env:HOST = $ListenHost
    }
    if (-not [string]::IsNullOrWhiteSpace($DataDir)) {
        $env:DATA_DIR = $DataDir
    }
    if (-not [string]::IsNullOrWhiteSpace($DistDir)) {
        $env:DIST_DIR = $DistDir
    }

    Set-Location -LiteralPath $RepoDir
    $bindDisplay = "${ListenHost}:${Port}"
    Write-Output "[INFO] Starting PACE CSE Node server on $bindDisplay from $RepoDir"

    if (-not [string]::IsNullOrWhiteSpace($LogFile)) {
        $logParent = Split-Path -Parent $LogFile
        if ((-not [string]::IsNullOrWhiteSpace($logParent)) -and (-not (Test-Path -LiteralPath $logParent))) {
            New-Item -ItemType Directory -Path $logParent -Force | Out-Null
        }
        & $resolvedNode $serverEntry *>> $LogFile
    }
    else {
        & $resolvedNode $serverEntry
    }

    exit $LASTEXITCODE
}
catch {
    Write-Error "[ERROR] $_"
    exit 1
}
