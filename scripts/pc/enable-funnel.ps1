param(
    [Alias("Port")]
    [int]$OriginPort = 8787,
    [string]$OriginHost = "127.0.0.1",
    [string]$RepoDir = "",
    [string]$TailscaleExe = "",
    [switch]$Off,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Resolve-TailscaleExe {
    param(
        [string]$ExplicitPath,
        [switch]$AllowMissing
    )

    if (-not [string]::IsNullOrWhiteSpace($ExplicitPath)) {
        if (-not (Test-Path -LiteralPath $ExplicitPath)) {
            throw "Tailscale executable not found at: $ExplicitPath"
        }
        return (Resolve-Path -LiteralPath $ExplicitPath).Path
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

    if ($AllowMissing) {
        return ""
    }

    throw "Could not find tailscale.exe. Install Tailscale for Windows or pass -TailscaleExe <path>."
}

function Test-RepoEnvSecret {
    param(
        [string]$EnvPath,
        [string]$VarName
    )

    if (-not (Test-Path -LiteralPath $EnvPath)) {
        return $false
    }

    $lines = Get-Content -LiteralPath $EnvPath -ErrorAction Stop
    if ($null -eq $lines) {
        return $false
    }

    $hasValue = $false
    $pattern = "^\s*(?:export\s+)?$([regex]::Escape($VarName))\s*=\s*(.*)$"
    foreach ($line in $lines) {
        if ([string]::IsNullOrWhiteSpace($line)) {
            continue
        }
        $trimmedLine = $line.TrimStart()
        if ($trimmedLine.StartsWith("#")) {
            continue
        }
        if ($line -match $pattern) {
            $rawVal = $Matches[1].Trim()
            $parsedVal = ""
            if ($rawVal.StartsWith('"')) {
                if ($rawVal -match '^"((?:[^"\\]|\\.)*)"') {
                    $parsedVal = $Matches[1]
                }
                else {
                    $parsedVal = $rawVal.Trim('"')
                }
            }
            elseif ($rawVal.StartsWith("'")) {
                if ($rawVal -match "^'([^']*)'") {
                    $parsedVal = $Matches[1]
                }
                else {
                    $parsedVal = $rawVal.Trim("'")
                }
            }
            else {
                $parsedVal = ($rawVal -replace '(^|\s)#.*$', '').Trim()
            }
            $hasValue = -not [string]::IsNullOrWhiteSpace($parsedVal)
        }
    }

    return $hasValue
}

function Get-TailscaleHttpsUrl {
    param([string]$TailscalePath)

    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        $rawLines = & $TailscalePath status --json 2>$null
        if ($LASTEXITCODE -ne 0) {
            return ""
        }
        $rawJson = ($rawLines -join "`n").Trim()
        if ([string]::IsNullOrWhiteSpace($rawJson)) {
            return ""
        }
        $statusObj = $rawJson | ConvertFrom-Json
        if ($null -ne $statusObj) {
            $selfProp = $statusObj.PSObject.Properties["Self"]
            if (($null -ne $selfProp) -and ($null -ne $selfProp.Value)) {
                $dnsProp = $selfProp.Value.PSObject.Properties["DNSName"]
                if (($null -ne $dnsProp) -and (-not [string]::IsNullOrWhiteSpace([string]$dnsProp.Value))) {
                    $dnsName = ([string]$dnsProp.Value).TrimEnd('.')
                    if (-not [string]::IsNullOrWhiteSpace($dnsName)) {
                        return "https://$dnsName"
                    }
                }
            }
        }
    }
    catch {
        return ""
    }
    finally {
        $ErrorActionPreference = $prevPref
    }

    return ""
}

try {
    if ($OriginPort -eq 11434) {
        throw "Refusing to expose port 11434 (Ollama). Tailscale Funnel must forward to the Node backend (127.0.0.1:8787) only."
    }
    if (($OriginPort -lt 1) -or ($OriginPort -gt 65535)) {
        throw "OriginPort must be between 1 and 65535."
    }
    if ($OriginHost -ne "127.0.0.1") {
        throw "Refusing OriginHost '$OriginHost'. Tailscale Funnel must forward to 127.0.0.1 only."
    }

    if ([string]::IsNullOrWhiteSpace($RepoDir)) {
        $RepoDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..\..")).Path
    }
    else {
        $RepoDir = (Resolve-Path -LiteralPath $RepoDir).Path
    }

    $envPath = Join-Path $RepoDir ".env"
    if (-not $Off) {
        if (-not (Test-Path -LiteralPath $envPath)) {
            throw "Refusing to enable Funnel: '$envPath' not found. Create .env with a non-empty PC_SHARED_SECRET before exposing the Node server."
        }
        $hasSecret = Test-RepoEnvSecret -EnvPath $envPath -VarName "PC_SHARED_SECRET"
        if (-not $hasSecret) {
            throw "Refusing to enable Funnel: PC_SHARED_SECRET must have a non-empty value in '$envPath' before exposing the Node server."
        }
    }

    $resolvedExe = Resolve-TailscaleExe -ExplicitPath $TailscaleExe -AllowMissing:$DryRun
    $displayExe = if ([string]::IsNullOrWhiteSpace($resolvedExe)) { "tailscale.exe" } else { $resolvedExe }
    $targetUrl = "http://${OriginHost}:${OriginPort}"

    if ($Off) {
        $offArgs = @("funnel", "--https=443", "off")
        if ($DryRun) {
            if ([string]::IsNullOrWhiteSpace($resolvedExe)) {
                Write-Warning "[WARN] tailscale.exe was not found on PATH or standard install locations."
            }
            Write-Output "[DRYRUN] Would disable Tailscale Funnel on HTTPS port 443:"
            Write-Output "         Cmd: $displayExe $($offArgs -join ' ')"
            exit 0
        }

        Write-Output "[INFO] Disabling Tailscale Funnel on HTTPS port 443..."
        & $resolvedExe @offArgs
        if ($LASTEXITCODE -ne 0) {
            throw "tailscale funnel --https=443 off failed with exit code $LASTEXITCODE. Check 'tailscale funnel status' or run 'tailscale funnel reset'."
        }
        Write-Output "[OK] Tailscale Funnel disabled."
        exit 0
    }

    $onArgs = @("funnel", "--bg", "--https=443", $targetUrl)
    if ($DryRun) {
        if ([string]::IsNullOrWhiteSpace($resolvedExe)) {
            Write-Warning "[WARN] tailscale.exe was not found on PATH or standard install locations."
        }
        Write-Output "[DRYRUN] PC_SHARED_SECRET is set in $envPath (value hidden)."
        Write-Output "[DRYRUN] Would enable persistent Tailscale Funnel -> $targetUrl (HTTPS 443):"
        Write-Output "         Cmd: $displayExe $($onArgs -join ' ')"
        Write-Output "[DRYRUN] Public URL format: https://<pc>.<tailnet>.ts.net"
        exit 0
    }

    Write-Output "[INFO] PC_SHARED_SECRET verified in $envPath (value hidden)."
    Write-Output "[INFO] Enabling persistent Tailscale Funnel -> $targetUrl (HTTPS 443)..."
    & $resolvedExe @onArgs
    if ($LASTEXITCODE -ne 0) {
        throw "tailscale funnel failed with exit code $LASTEXITCODE. Ensure Tailscale is connected ('tailscale up --unattended'), MagicDNS/HTTPS are enabled, and Funnel is approved in your tailnet policy."
    }

    $publicUrl = Get-TailscaleHttpsUrl -TailscalePath $resolvedExe
    Write-Output "[OK] Tailscale Funnel enabled (persists across reboots)."
    if (-not [string]::IsNullOrWhiteSpace($publicUrl)) {
        Write-Output "[OK] Public HTTPS URL: $publicUrl"
    }
    else {
        Write-Warning "[WARN] Could not read Self.DNSName from 'tailscale status --json'. Run '$resolvedExe funnel status' to view your https://<pc>.<tailnet>.ts.net URL."
    }

    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        Write-Output ""
        Write-Output "=== Tailscale Funnel Status ==="
        & $resolvedExe funnel status
    }
    finally {
        $ErrorActionPreference = $prevPref
    }

    exit 0
}
catch {
    Write-Error "[ERROR] $_"
    exit 1
}
