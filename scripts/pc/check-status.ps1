param(
    [int]$NodePort = 8787,
    [string]$OllamaUrl = "http://127.0.0.1:11434",
    [string]$TailscaleExe = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"

function Resolve-TailscaleExe {
    param([string]$ExplicitPath)

    if (-not [string]::IsNullOrWhiteSpace($ExplicitPath)) {
        if (Test-Path -LiteralPath $ExplicitPath) {
            return (Resolve-Path -LiteralPath $ExplicitPath).Path
        }
        return ""
    }

    $cmd = Get-Command tailscale -ErrorAction SilentlyContinue
    if ($null -ne $cmd) {
        return $cmd.Source
    }

    $candidates = @()
    if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
        $candidates += (Join-Path (Join-Path $env:ProgramFiles "Tailscale") "tailscale.exe")
        $candidates += (Join-Path (Join-Path $env:ProgramFiles "Tailscale IPN") "tailscale.exe")
    }
    $programFilesX86 = [Environment]::GetEnvironmentVariable("ProgramFiles(x86)")
    if (-not [string]::IsNullOrWhiteSpace($programFilesX86)) {
        $candidates += (Join-Path (Join-Path $programFilesX86 "Tailscale") "tailscale.exe")
        $candidates += (Join-Path (Join-Path $programFilesX86 "Tailscale IPN") "tailscale.exe")
    }
    if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        $candidates += (Join-Path (Join-Path $env:LOCALAPPDATA "Programs\Tailscale") "tailscale.exe")
    }

    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
    }

    return ""
}

$taskNames = @(
    "PACE-CSE-Ollama",
    "PACE-CSE-Node",
    "PACE-CSE-Backup",
    "PACE-CSE-BackupVerify"
)

Write-Output "=== Task Scheduler Status ==="
foreach ($name in $taskNames) {
    $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($null -eq $task) {
        Write-Output "[WARN] $name : Not registered"
    }
    else {
        $info = Get-ScheduledTaskInfo -TaskName $name -ErrorAction SilentlyContinue
        $state = $task.State
        $lastResult = if ($null -ne $info) { $info.LastTaskResult } else { "n/a" }
        Write-Output "[INFO] $name : State=$state LastResult=$lastResult"
    }
}

$legacyTask = Get-ScheduledTask -TaskName "PACE-CSE-Tunnel" -ErrorAction SilentlyContinue
if ($null -ne $legacyTask) {
    $legacyState = $legacyTask.State
    Write-Output "[WARN] PACE-CSE-Tunnel : Legacy task still registered (State=$legacyState). Run .\scripts\pc\register-tasks.ps1 -Unregister to remove it."
}

Write-Output ""
Write-Output "=== Ollama Tags & GPU Check ==="
try {
    $tagsUri = ($OllamaUrl.TrimEnd('/')) + "/api/tags"
    $tags = Invoke-RestMethod -Uri $tagsUri -TimeoutSec 5
    $modelNames = @()
    if ($null -ne $tags) {
        $modelsProp = $tags.PSObject.Properties["models"]
        if (($null -ne $modelsProp) -and ($null -ne $modelsProp.Value)) {
            $modelNames = @($modelsProp.Value | ForEach-Object { $_.name })
        }
    }
    $modelList = if ($modelNames.Count -gt 0) { $modelNames -join ", " } else { "(none)" }
    Write-Output "[OK] Ollama reachable at $OllamaUrl | Models: $modelList"
}
catch {
    Write-Output "[FAIL] Ollama not reachable at $OllamaUrl : $_"
}

$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
if ($null -ne $ollamaCmd) {
    Write-Output ""
    Write-Output "Running 'ollama ps' (confirm PROCESSOR shows 100% GPU when a model is loaded):"
    & $ollamaCmd.Source ps
}

Write-Output ""
Write-Output "=== Node Backend Check ==="
try {
    $nodeUri = "http://127.0.0.1:$NodePort/api/content"
    $resp = Invoke-WebRequest -Uri $nodeUri -UseBasicParsing -TimeoutSec 5
    $statusCode = $resp.StatusCode
    Write-Output "[OK] Node backend reachable at $nodeUri (HTTP $statusCode)"
}
catch {
    Write-Output "[FAIL] Node backend not reachable on port $NodePort : $_"
}

Write-Output ""
Write-Output "=== Tailscale Funnel Status ==="
$resolvedTailscale = Resolve-TailscaleExe -ExplicitPath $TailscaleExe
if ([string]::IsNullOrWhiteSpace($resolvedTailscale)) {
    Write-Output "[WARN] tailscale.exe not found on PATH or standard install locations."
}
else {
    try {
        $statusLines = & $resolvedTailscale status --json 2>$null
        if ($LASTEXITCODE -eq 0) {
            $rawJson = ($statusLines -join "`n").Trim()
            if (-not [string]::IsNullOrWhiteSpace($rawJson)) {
                $statusObj = $rawJson | ConvertFrom-Json
                $backendState = "unknown"
                $publicUrl = "(unavailable)"
                if ($null -ne $statusObj) {
                    $stateProp = $statusObj.PSObject.Properties["BackendState"]
                    if (($null -ne $stateProp) -and (-not [string]::IsNullOrWhiteSpace([string]$stateProp.Value))) {
                        $backendState = [string]$stateProp.Value
                    }
                    $selfProp = $statusObj.PSObject.Properties["Self"]
                    if (($null -ne $selfProp) -and ($null -ne $selfProp.Value)) {
                        $dnsProp = $selfProp.Value.PSObject.Properties["DNSName"]
                        if (($null -ne $dnsProp) -and (-not [string]::IsNullOrWhiteSpace([string]$dnsProp.Value))) {
                            $dnsName = ([string]$dnsProp.Value).TrimEnd('.')
                            if (-not [string]::IsNullOrWhiteSpace($dnsName)) {
                                $publicUrl = "https://$dnsName"
                            }
                        }
                    }
                }
                Write-Output "[INFO] Tailscale state: $backendState | URL: $publicUrl"
            }
        }
        else {
            Write-Output "[WARN] 'tailscale status --json' exited with code $LASTEXITCODE."
        }
    }
    catch {
        Write-Output "[WARN] Failed to query Tailscale status: $_"
    }

    & $resolvedTailscale funnel status
    if ($LASTEXITCODE -ne 0) {
        Write-Output "[WARN] 'tailscale funnel status' exited with code $LASTEXITCODE."
    }
}
