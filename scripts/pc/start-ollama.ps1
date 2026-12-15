param(
    [string]$BindHost = "127.0.0.1:11434",
    [int]$NumParallel = 2,
    [int]$MaxLoadedModels = 1,
    [string]$KeepAlive = "30m",
    [string]$ModelsDir = "",
    [string]$OllamaExe = "",
    [string]$LogFile = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Resolve-OllamaExe {
    param([string]$ExplicitPath)

    if (-not [string]::IsNullOrWhiteSpace($ExplicitPath)) {
        if (-not (Test-Path -LiteralPath $ExplicitPath)) {
            throw "Ollama executable not found at: $ExplicitPath"
        }
        return (Resolve-Path -LiteralPath $ExplicitPath).Path
    }

    $cmd = Get-Command ollama -ErrorAction SilentlyContinue
    if ($null -ne $cmd) {
        return $cmd.Source
    }

    $candidates = @()
    if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        $candidates += (Join-Path (Join-Path $env:LOCALAPPDATA "Programs\Ollama") "ollama.exe")
    }
    if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
        $candidates += (Join-Path (Join-Path $env:ProgramFiles "Ollama") "ollama.exe")
    }

    # A SYSTEM scheduled task has no per-user PATH or LOCALAPPDATA, so also look in every user profile.
    $usersRoot = Join-Path $env:SystemDrive "Users"
    if (Test-Path -LiteralPath $usersRoot) {
        foreach ($profileDir in (Get-ChildItem -LiteralPath $usersRoot -Directory -ErrorAction SilentlyContinue)) {
            $candidates += (Join-Path $profileDir.FullName "AppData\Local\Programs\Ollama\ollama.exe")
        }
    }

    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
    }

    throw "Could not find ollama.exe. Install Ollama or pass -OllamaExe <path>."
}

try {
    if ($BindHost -notmatch '^(127\.0\.0\.1|localhost)(:\d{1,5})?$') {
        throw "Refusing non-loopback BindHost '$BindHost'. Bind Ollama to 127.0.0.1 only."
    }
    if ($NumParallel -lt 1) {
        throw "NumParallel must be at least 1."
    }
    if ($MaxLoadedModels -lt 1) {
        throw "MaxLoadedModels must be at least 1."
    }

    $resolvedExe = Resolve-OllamaExe -ExplicitPath $OllamaExe

    $env:OLLAMA_HOST = $BindHost
    $env:OLLAMA_NUM_PARALLEL = [string]$NumParallel
    $env:OLLAMA_MAX_LOADED_MODELS = [string]$MaxLoadedModels
    $env:OLLAMA_KEEP_ALIVE = $KeepAlive

    if (-not [string]::IsNullOrWhiteSpace($ModelsDir)) {
        if (-not (Test-Path -LiteralPath $ModelsDir)) {
            New-Item -ItemType Directory -Path $ModelsDir -Force | Out-Null
        }
        $env:OLLAMA_MODELS = $ModelsDir
    }

    Write-Output "[INFO] Starting Ollama on $BindHost (OLLAMA_NUM_PARALLEL=$NumParallel, OLLAMA_MAX_LOADED_MODELS=$MaxLoadedModels)"

    if (-not [string]::IsNullOrWhiteSpace($LogFile)) {
        $logParent = Split-Path -Parent $LogFile
        if ((-not [string]::IsNullOrWhiteSpace($logParent)) -and (-not (Test-Path -LiteralPath $logParent))) {
            New-Item -ItemType Directory -Path $logParent -Force | Out-Null
        }
        # Ollama logs to stderr; under Stop, Windows PowerShell 5.1 would treat those lines as errors and quit.
        $ErrorActionPreference = "Continue"
        & $resolvedExe serve *>> $LogFile
    }
    else {
        & $resolvedExe serve
    }

    exit $LASTEXITCODE
}
catch {
    Write-Error "[ERROR] $_"
    exit 1
}
