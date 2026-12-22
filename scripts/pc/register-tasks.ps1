param(
    [string]$RepoDir = "",
    [string]$DataDir = "",
    [string]$BackupDest = "",
    [int]$KeepBackups = 14,
    [string]$BackupTime = "02:30",
    # Extra backup destinations, separated by ';' (second drive, Google Drive for desktop folder).
    [string]$MirrorDest = "",
    [string]$VerifyTime = "03:30",
    [ValidateSet("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")]
    [string]$VerifyDay = "Sunday",
    [int]$NodePort = 8787,
    [string]$ListenHost = "127.0.0.1",
    [int]$OllamaParallel = 2,
    [string]$ModelsDir = "",
    [string]$LogDir = "",
    [string]$TaskUser = "SYSTEM",
    [switch]$DryRun,
    [switch]$Unregister
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$TaskNames = @(
    "PACE-CSE-Ollama",
    "PACE-CSE-Node",
    "PACE-CSE-Backup",
    "PACE-CSE-BackupVerify"
)

$LegacyTaskNames = @(
    "PACE-CSE-Tunnel"
)

function Format-PsArg {
    param([string]$Value)
    return '"' + $Value.Replace('"', '\"') + '"'
}

function Test-IsAdministrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Build-PowerShellArgs {
    param(
        [string]$ScriptPath,
        [hashtable]$Params
    )

    $parts = @(
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        (Format-PsArg $ScriptPath)
    )

    foreach ($key in $Params.Keys) {
        $val = $Params[$key]
        if (($null -ne $val) -and (-not [string]::IsNullOrWhiteSpace([string]$val))) {
            $parts += "-$key"
            $parts += (Format-PsArg ([string]$val))
        }
    }

    return ($parts -join " ")
}

try {
    if ($Unregister) {
        if ((-not $DryRun) -and (-not (Test-IsAdministrator))) {
            throw "Administrator privileges are required to unregister scheduled tasks."
        }
        $allTasks = @($TaskNames + $LegacyTaskNames)
        foreach ($name in $allTasks) {
            if ($DryRun) {
                Write-Output "[DRYRUN] Would unregister task: $name"
            }
            else {
                $existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
                if ($null -ne $existing) {
                    Unregister-ScheduledTask -TaskName $name -Confirm:$false
                    Write-Output "[OK] Unregistered $name"
                }
                else {
                    Write-Output "[INFO] Task not present: $name"
                }
            }
        }
        exit 0
    }

    if ([string]::IsNullOrWhiteSpace($RepoDir)) {
        $RepoDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..\..")).Path
    }
    else {
        $RepoDir = (Resolve-Path -LiteralPath $RepoDir).Path
    }

    if ([string]::IsNullOrWhiteSpace($BackupDest)) {
        throw "-BackupDest is required."
    }
    if ($KeepBackups -lt 1) {
        throw "-KeepBackups must be at least 1."
    }
    if ($BackupTime -notmatch '^\d{2}:\d{2}$') {
        throw "-BackupTime must use HH:mm 24-hour format (e.g. 02:30)."
    }
    if ($VerifyTime -notmatch '^\d{2}:\d{2}$') {
        throw "-VerifyTime must use HH:mm 24-hour format (e.g. 03:30)."
    }
    if ($NodePort -eq 11434) {
        throw "-NodePort cannot be 11434 (reserved for Ollama)."
    }
    if (($NodePort -lt 1) -or ($NodePort -gt 65535)) {
        throw "-NodePort must be between 1 and 65535."
    }
    if ($OllamaParallel -lt 1) {
        throw "-OllamaParallel must be at least 1."
    }

    $effectiveDataDir = $DataDir
    if ([string]::IsNullOrWhiteSpace($effectiveDataDir)) {
        $effectiveDataDir = Join-Path $RepoDir "data"
    }
    $resolvedDataFull = [System.IO.Path]::GetFullPath($effectiveDataDir).TrimEnd('\')
    $resolvedDestFull = [System.IO.Path]::GetFullPath($BackupDest).TrimEnd('\')
    if (($resolvedDestFull.Equals($resolvedDataFull, [System.StringComparison]::OrdinalIgnoreCase)) -or
        ($resolvedDestFull.StartsWith($resolvedDataFull + '\', [System.StringComparison]::OrdinalIgnoreCase))) {
        throw "Refusing -BackupDest '$BackupDest' because it is inside or equal to DATA_DIR '$effectiveDataDir'."
    }
    $mirrorList = @()
    if (-not [string]::IsNullOrWhiteSpace($MirrorDest)) {
        $mirrorList = @($MirrorDest.Split(';') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" })
    }
    foreach ($mirror in $mirrorList) {
        $mirrorFull = [System.IO.Path]::GetFullPath($mirror).TrimEnd('\')
        if (($mirrorFull.Equals($resolvedDataFull, [System.StringComparison]::OrdinalIgnoreCase)) -or
            ($mirrorFull.StartsWith($resolvedDataFull + '\', [System.StringComparison]::OrdinalIgnoreCase))) {
            throw "Refusing -MirrorDest '$mirror' because it is inside or equal to DATA_DIR '$effectiveDataDir'."
        }
        if ($mirrorFull.Equals($resolvedDestFull, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "Refusing -MirrorDest '$mirror' because it is the same as -BackupDest."
        }
    }

    if ([string]::IsNullOrWhiteSpace($LogDir)) {
        $LogDir = Join-Path $RepoDir "logs\pc"
    }

    $pcScriptsDir = Join-Path (Join-Path $RepoDir "scripts") "pc"
    $ollamaScript = Join-Path $pcScriptsDir "start-ollama.ps1"
    $serverScript = Join-Path $pcScriptsDir "start-server.ps1"
    $backupScript = Join-Path $pcScriptsDir "run-backup.ps1"

    foreach ($scriptFile in @($ollamaScript, $serverScript, $backupScript)) {
        if (-not (Test-Path -LiteralPath $scriptFile)) {
            throw "Required script missing: $scriptFile"
        }
    }

    if ((-not $DryRun) -and (-not (Test-IsAdministrator))) {
        throw "Run PowerShell as Administrator to register Task Scheduler tasks (or pass -DryRun to preview)."
    }

    $psExe = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"

    $ollamaParams = [ordered]@{
        BindHost = "127.0.0.1:11434"
        NumParallel = $OllamaParallel
        ModelsDir = $ModelsDir
        LogFile = (Join-Path $LogDir "ollama.log")
    }
    $serverParams = [ordered]@{
        RepoDir = $RepoDir
        DataDir = $DataDir
        Port = $NodePort
        ListenHost = $ListenHost
        LogFile = (Join-Path $LogDir "server.log")
    }
    $backupParams = [ordered]@{
        BackupDest = $BackupDest
        RepoDir = $RepoDir
        DataDir = $DataDir
        Keep = $KeepBackups
        MirrorDest = $MirrorDest
        LogFile = (Join-Path $LogDir "backup.log")
    }
    $verifyParams = [ordered]@{
        BackupDest = $BackupDest
        RepoDir = $RepoDir
        DataDir = $DataDir
        MirrorDest = $MirrorDest
        LogFile = (Join-Path $LogDir "backup-verify.log")
    }
    $verifyArgs = (Build-PowerShellArgs -ScriptPath $backupScript -Params $verifyParams) + " -Verify"

    $daemonSettings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -RestartCount 3 `
        -RestartInterval (New-TimeSpan -Minutes 1) `
        -MultipleInstances IgnoreNew

    $backupSettings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -StartWhenAvailable `
        -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
        -MultipleInstances IgnoreNew

    $ollamaTrigger = New-ScheduledTaskTrigger -AtStartup
    $nodeTrigger = New-ScheduledTaskTrigger -AtStartup
    $nodeTrigger.Delay = "PT15S"
    $backupTrigger = New-ScheduledTaskTrigger -Daily -At $BackupTime
    # The ScheduledTasks cmdlets have no monthly trigger; every four weeks is the closest.
    $verifyTrigger = New-ScheduledTaskTrigger -Weekly -WeeksInterval 4 -DaysOfWeek $VerifyDay -At $VerifyTime

    $definitions = @(
        @{
            Name = "PACE-CSE-Ollama"
            Desc = "Starts Ollama bound to 127.0.0.1:11434 with parallel slots for PACE CSE."
            Args = (Build-PowerShellArgs -ScriptPath $ollamaScript -Params $ollamaParams)
            Trigger = $ollamaTrigger
            Settings = $daemonSettings
        },
        @{
            Name = "PACE-CSE-Node"
            Desc = "Starts the PACE CSE Node backend on port $NodePort."
            Args = (Build-PowerShellArgs -ScriptPath $serverScript -Params $serverParams)
            Trigger = $nodeTrigger
            Settings = $daemonSettings
        },
        @{
            Name = "PACE-CSE-Backup"
            Desc = "Daily backup of PACE CSE DATA_DIR to $BackupDest (keep newest $KeepBackups)."
            Args = (Build-PowerShellArgs -ScriptPath $backupScript -Params $backupParams)
            Trigger = $backupTrigger
            Settings = $backupSettings
        },
        @{
            Name = "PACE-CSE-BackupVerify"
            Desc = "Every four weeks: checks the newest PACE CSE backup in $BackupDest (and mirrors) opens and parses."
            Args = $verifyArgs
            Trigger = $verifyTrigger
            Settings = $backupSettings
        }
    )

    foreach ($def in $definitions) {
        $taskName = $def.Name
        $taskArgs = $def.Args
        if ($DryRun) {
            Write-Output "[DRYRUN] Task: $taskName (User=$TaskUser)"
            Write-Output "         Cmd : $psExe $taskArgs"
        }
        else {
            $action = New-ScheduledTaskAction -Execute $psExe -Argument $taskArgs -WorkingDirectory $RepoDir
            $serviceAccounts = @("SYSTEM", "NT AUTHORITY\SYSTEM", "LOCAL SERVICE", "NT AUTHORITY\LOCAL SERVICE", "NETWORK SERVICE", "NT AUTHORITY\NETWORK SERVICE")
            $logonType = if ($serviceAccounts -contains $TaskUser.ToUpperInvariant()) { "ServiceAccount" } else { "S4U" }
            $principal = New-ScheduledTaskPrincipal -UserId $TaskUser -LogonType $logonType -RunLevel Highest
            Register-ScheduledTask `
                -TaskName $taskName `
                -Action $action `
                -Trigger $def.Trigger `
                -Settings $def.Settings `
                -Principal $principal `
                -Description $def.Desc `
                -Force | Out-Null
            Write-Output "[OK] Registered task $taskName (User=$TaskUser)"
        }
    }

    if ((-not $DryRun) -and ($TaskUser -eq "SYSTEM") -and ([string]::IsNullOrWhiteSpace($ModelsDir))) {
        Write-Warning "[WARN] Tasks run as SYSTEM without -ModelsDir. Pull models with OLLAMA_MODELS set to a shared path or pass -ModelsDir."
    }

    exit 0
}
catch {
    Write-Error "[ERROR] $_"
    exit 1
}
