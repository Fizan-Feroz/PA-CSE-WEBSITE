param(
    [string]$BackupDest = "",
    [string]$RepoDir = "",
    [string]$DataDir = "",
    [int]$Keep = 14,
    # Extra backup destinations (second drive, Google Drive for desktop folder). Separate several
    # with ';'. Each becomes one --mirror for scripts/backup-data.mjs.
    [string]$MirrorDest = "",
    # Check the newest backup in -BackupDest and each -MirrorDest instead of making a new one.
    [switch]$Verify,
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

    if ([string]::IsNullOrWhiteSpace($BackupDest)) {
        $BackupDest = $env:BACKUP_DIR
    }
    if ([string]::IsNullOrWhiteSpace($BackupDest)) {
        throw "Backup destination is required (-BackupDest <dir> or BACKUP_DIR env)."
    }
    if ($Keep -lt 1) {
        throw "-Keep must be at least 1."
    }

    $backupScript = Join-Path (Join-Path $RepoDir "scripts") "backup-data.mjs"
    if (-not (Test-Path -LiteralPath $backupScript)) {
        throw "Backup script not found at: $backupScript"
    }

    $mirrors = @()
    if (-not [string]::IsNullOrWhiteSpace($MirrorDest)) {
        $mirrors = @($MirrorDest.Split(';') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" })
    }

    $resolvedNode = Resolve-NodeExe -ExplicitPath $NodeExe
    if ($Verify) {
        $nodeArgs = @($backupScript, "--verify", "--dest", $BackupDest)
    }
    else {
        $nodeArgs = @($backupScript, "--dest", $BackupDest, "--keep", [string]$Keep)
    }
    foreach ($mirror in $mirrors) {
        $nodeArgs += @("--mirror", $mirror)
    }
    if (-not [string]::IsNullOrWhiteSpace($DataDir)) {
        $nodeArgs += @("--data-dir", $DataDir)
    }

    Set-Location -LiteralPath $RepoDir
    $mirrorNote = if ($mirrors.Count -gt 0) { " + mirrors: " + ($mirrors -join ", ") } else { "" }
    if ($Verify) {
        Write-Output "[INFO] Verifying newest backup in $BackupDest$mirrorNote"
    }
    else {
        Write-Output "[INFO] Running data backup to $BackupDest (keep=$Keep)$mirrorNote"
    }

    if (-not [string]::IsNullOrWhiteSpace($LogFile)) {
        $logParent = Split-Path -Parent $LogFile
        if ((-not [string]::IsNullOrWhiteSpace($logParent)) -and (-not (Test-Path -LiteralPath $logParent))) {
            New-Item -ItemType Directory -Path $logParent -Force | Out-Null
        }
        & $resolvedNode @nodeArgs *>> $LogFile
    }
    else {
        & $resolvedNode @nodeArgs
    }

    exit $LASTEXITCODE
}
catch {
    Write-Error "[ERROR] $_"
    exit 1
}
