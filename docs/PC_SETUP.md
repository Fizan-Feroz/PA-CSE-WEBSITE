# PACE CSE College PC Setup Guide

Runbook for the college PC hosting [`server/index.mjs`](../server/index.mjs), Ollama (local student-chat model), Tailscale Funnel, and automated daily backups.

- **Target hardware**: Ryzen 5, 16 GB RAM, NVIDIA RTX 2070 Super (8 GB VRAM).
- **Primary OS**: Windows 10/11 using PowerShell scripts in [`scripts/pc/`](../scripts/pc/register-tasks.ps1). If the PC runs Linux instead, see [Section 7](#7-if-the-pc-runs-linux).
- **Security model**: Ollama listens only on `127.0.0.1:11434`. Tailscale Funnel forwards public HTTPS traffic only to the Node server on `127.0.0.1:8787` (`HOST=127.0.0.1`) — **never** to Ollama. Vercel authenticates to `/api/student-chat` using the `x-pc-secret` header (`PC_SHARED_SECRET`). No secrets are stored in git or `.ps1` files.

---

## 1. Prerequisites

1. **NVIDIA Driver**: Install the current NVIDIA Game Ready or Studio driver for the RTX 2070 Super.
2. **Node.js 24+ LTS**: Required for built-in `node:sqlite` (tested on Node 26). Verify `node --version` works in PowerShell.
3. **Ollama for Windows**: Install Ollama, then **disable Ollama's tray app auto-start** in Windows Startup Apps (Task Manager -> Startup apps -> Ollama -> Disabled) and quit any running tray instance so Task Scheduler owns `ollama serve` with `OLLAMA_HOST=127.0.0.1:11434` and `OLLAMA_NUM_PARALLEL=2`.
4. **Tailscale for Windows**: Create a Tailscale account (or use the department tailnet) and install Tailscale on the PC (`winget install --id Tailscale.Tailscale` or the official Windows installer).

---

## 2. Pull the Model and Verify 100% GPU Execution

Set `OLLAMA_MODELS` to a shared folder if Task Scheduler will run as `SYSTEM` (for example `C:\OllamaModels`), because `SYSTEM` cannot see models stored under a regular user's `%USERPROFILE%\.ollama`.

```powershell
# Optional but recommended when running Task Scheduler as SYSTEM:
$env:OLLAMA_MODELS = "C:\OllamaModels"
$env:OLLAMA_HOST = "127.0.0.1:11434"
$env:OLLAMA_NUM_PARALLEL = "2"

# Pull the student chat model:
ollama pull qwen3:8b
```

Verify the model fits completely in the RTX 2070 Super's 8 GB VRAM with 2 parallel slots:

1. Start Ollama via [`scripts/pc/start-ollama.ps1`](../scripts/pc/start-ollama.ps1) in one PowerShell window:
   ```powershell
   .\scripts\pc\start-ollama.ps1 -ModelsDir "C:\OllamaModels" -NumParallel 2
   ```
2. In a second PowerShell window, send a prompt and inspect `ollama ps`:
   ```powershell
   ollama run qwen3:8b "Explain demand paging in 3 sentences."
   ollama ps
   ```
3. Check the `PROCESSOR` column in `ollama ps`: it **must show `100% GPU`**.
   - If it shows any CPU offload (for example `85%/15% CPU/GPU`), close background GPU-using apps (browsers, display overlays) and re-check, or reduce concurrency to `-NumParallel 1` and `LOCAL_MAX_CONCURRENT=1` in `.env` so every request stays on the GPU.
   - Stop the manual test window (`Ctrl+C`) once verified, before registering Task Scheduler tasks.

---

## 3. Install App, Build Frontend & Configure `.env`

From the repository root:

```powershell
npm ci
npm run build
```

Create a `.env` file in the repository root (already git-ignored via [`.gitignore`](../.gitignore); never commit it). Set strong random values for secrets:

```dotenv
PORT=8787
HOST=127.0.0.1
DATA_DIR=C:\pace-cse-data

# Faculty & HOD sessions + Faculty Desk AI (PC GEMINI_API_KEY stays for Faculty Desk)
FACULTY_AUTH_SECRET=replace-with-long-random-hex
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.8-flash

# Local Ollama student chat
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:8b
LOCAL_MAX_CONCURRENT=2
LOCAL_QUEUE_MAX=2
LOCAL_QUEUE_WAIT_MS=10000
LOCAL_TIMEOUT_MS=40000
LOCAL_COOLDOWN_MS=30000

# Shared secret checked on POST /api/student-chat via x-pc-secret
PC_SHARED_SECRET=replace-with-another-long-random-hex
# Keep off so student questions never fall back to the PC's Faculty Desk Gemini key
STUDENT_GEMINI_FALLBACK=off
```

Seed the HOD and faculty accounts into `DATA_DIR/allowlist.json` using [`scripts/seed-allowlist.mjs`](../scripts/seed-allowlist.mjs):

```powershell
node scripts/seed-allowlist.mjs --username hod --name "Dr. Sharmila Kumari M." --role hod
```

> **Single-process note**: [`server/lib/store.mjs`](../server/lib/store.mjs) serializes writes in-process. Run only one Node process against `DATA_DIR`.

---

## 4. Set Up Tailscale Funnel (Port 8787 Only)

### 4a. Tailscale Account, Approvals & Unattended Mode

1. Sign in to Tailscale on the college PC with the account you created.
2. In the **Tailscale Admin Console**:
   - Open **DNS** -> confirm **MagicDNS** is enabled, and click **Enable HTTPS** under **HTTPS Certificates**.
   - Open **Access controls** -> approve Funnel for your tailnet/node (**Add Funnel to policy**, or add `"attr": ["funnel"]` under `nodeAttrs` in the policy file).
   - Open **Machines** -> disable **key expiry** for the college PC (recommended so unattended servers do not stop after key expiration).
3. On Windows, Tailscale normally stops when a user signs out. Enable **unattended mode** from an **Administrator** PowerShell prompt so Tailscale stays connected at boot even when nobody is logged in:
   ```powershell
   tailscale up --unattended
   ```
   *(Equivalently, right-click the Tailscale tray icon -> **Preferences -> Run unattended**, or run `tailscale set --unattended`.)*

### 4b. Enable Persistent Funnel (Port 8787 Only)

Make sure Section 3's `.env` already exists and has a non-empty `PC_SHARED_SECRET`. [`scripts/pc/enable-funnel.ps1`](../scripts/pc/enable-funnel.ps1) refuses to run without `PC_SHARED_SECRET` in `.env` (never printing the secret), forwards strictly to `http://127.0.0.1:8787`, and explicitly refuses port `11434`.

Because `tailscale funnel --bg` persists across reboots inside the Tailscale service, you only need to run this once (no Task Scheduler task is required):

```powershell
# Preview the command and verify PC_SHARED_SECRET is present in .env:
.\scripts\pc\enable-funnel.ps1 -DryRun

# Enable persistent Funnel (run once from an Administrator PowerShell prompt):
.\scripts\pc\enable-funnel.ps1

# Turn Funnel off later if needed:
.\scripts\pc\enable-funnel.ps1 -Off
```

`enable-funnel.ps1` prints the PC's public `https://<pc>.<tailnet>.ts.net` URL (read from `tailscale status --json`) along with `tailscale funnel status`. *(If you ever need to clear all active Serve/Funnel rules manually, run `tailscale funnel reset`.)*

### 4c. Corresponding Vercel Settings

Once `enable-funnel.ps1` prints your `https://<pc>.<tailnet>.ts.net` address:

1. In `vercel.json`, replace the `REPLACE-WITH-TUNNEL-HOSTNAME.invalid` placeholder with `<pc>.<tailnet>.ts.net` (so the API rewrite destination becomes `https://<pc>.<tailnet>.ts.net/api/:path*`).
2. In Vercel Project Environment Variables, set `PC_BACKEND_URL=https://<pc>.<tailnet>.ts.net` (`https` origin only, no trailing slash or path), `PC_SHARED_SECRET` (matching the PC's `.env`), `GEMINI_API_KEY`, `GEMINI_MODEL`, `STUDENT_GEMINI=on`, `GEMINI_STUDENT_DAILY_CAP=500`, and `GEMINI_PER_STUDENT_DAILY_CAP=20`.

---

## 5. Register Boot Tasks & Daily Backups

Choose a backup destination **outside** `DATA_DIR` (for example a second drive `D:\pace-cse-backups` or `C:\pace-cse-backups`). [`scripts/backup-data.mjs`](../scripts/backup-data.mjs) refuses any destination inside or equal to `DATA_DIR`, copies `DATA_DIR` into a dated folder (`pace-cse-data-YYYY-MM-DD_HH-mm-ss-SSS`), snapshots every SQLite `*.db` file at the top of `DATA_DIR` (`portal.db` and any later ones such as `feedback.db` or `registrations.db`) with `VACUUM INTO` (the live `.db`, `-wal`, `-shm` and `-journal` files are never copied byte for byte), keeps the newest `N` backups, and never deletes files or folders it did not create.

Gallery photos (`DATA_DIR\gallery`) are not copied into each dated folder. The script keeps one copy in `<BackupDest>\pace-cse-gallery-mirror`, adds new photos to it and removes only photos the server has deleted. The server limits the gallery to 1 GB, and each faculty member or coordinator to 20% of that; set `GALLERY_LIMIT_MB` or `GALLERY_USER_LIMIT_MB` in `.env` to change this.

### Off-site copy (`--mirror`)

A backup on the same PC is lost with the PC. Pass one or more extra destinations and each run also copies the new dated folder and `pace-cse-gallery-mirror` there, with the same `--keep` pruning:

```powershell
node scripts\backup-data.mjs --dest "D:\pace-cse-backups" --mirror "E:\pace-cse-backups" --mirror "C:\Users\<you>\My Drive\pace-cse-backups" --keep 14
```

- Good targets are a second internal or USB drive and a Google Drive for desktop folder. The mirror's gallery is filled from the main backup's mirror, so it also keeps photos that the live gallery may have lost.
- A mirror that fails (drive unplugged, folder missing) is reported as `Mirror ... FAILED` and the run exits with code 1, but the main backup is kept. A mirror inside `DATA_DIR`, equal to `--dest` or inside `--dest` is refused.
- **Google Drive for desktop:** the scheduled tasks run as `SYSTEM`, which cannot see the `G:` drive that Drive's streaming mode creates for the signed-in user. Set Drive to **Mirror files** for the backup folder and point `--mirror` at the local path (for example `C:\Users\<you>\My Drive\pace-cse-backups`). Drive uploads it only while that user is signed in and Drive is running.
- The backups hold student records and faculty account data. Keep the off-site folder unshared, on an account the college approves.

### Checking backups (`--verify`)

```powershell
node scripts\backup-data.mjs --verify --dest "D:\pace-cse-backups" --mirror "E:\pace-cse-backups" --data-dir "C:\pace-cse-data"
```

For the newest backup in `--dest` and in each `--mirror`, this opens every `*.db` read-only and runs `PRAGMA integrity_check`, parses every `*.json`, and checks that every live gallery photo older than the backup is in the gallery mirror with the same size (only when `--data-dir` is given or `DATA_DIR` is set in `.env`). It writes nothing, prints one `ok`/`FAIL` line per check plus a `PASS`/`FAIL` summary, warns when the newest backup is more than 2 days old, and exits 1 on any failure.

### Register the tasks

Preview the Task Scheduler registration first with `-DryRun` (all paths and backup settings are parameters). `-MirrorDest` is optional; separate several destinations with `;`:

```powershell
.\scripts\pc\register-tasks.ps1 `
  -DataDir "C:\pace-cse-data" `
  -BackupDest "D:\pace-cse-backups" `
  -MirrorDest "E:\pace-cse-backups;C:\Users\<you>\My Drive\pace-cse-backups" `
  -KeepBackups 14 `
  -BackupTime "02:30" `
  -VerifyTime "03:30" `
  -VerifyDay Sunday `
  -OllamaParallel 2 `
  -ModelsDir "C:\OllamaModels" `
  -DryRun
```

Run the same command **without `-DryRun`** from an **Administrator** PowerShell prompt to register:

- `PACE-CSE-Ollama`: starts Ollama at boot on `127.0.0.1:11434` (`OLLAMA_NUM_PARALLEL=2`).
- `PACE-CSE-Node`: starts [`server/index.mjs`](../server/index.mjs) at boot (`HOST=127.0.0.1`, `PORT=8787`, 15s delay).
- `PACE-CSE-Backup`: runs [`scripts/pc/run-backup.ps1`](../scripts/pc/run-backup.ps1) daily at `02:30`, copying to each `-MirrorDest` too. Log: `logs\pc\backup.log`.
- `PACE-CSE-BackupVerify`: runs `run-backup.ps1 -Verify` every four weeks on `-VerifyDay` at `-VerifyTime` (the PowerShell Task Scheduler cmdlets have no monthly trigger, so four-weekly is the closest). Log: `logs\pc\backup-verify.log`. A failed check shows as a non-zero `LastResult` in [`scripts/pc/check-status.ps1`](../scripts/pc/check-status.ps1). Run it by hand any time with `Start-ScheduledTask -TaskName "PACE-CSE-BackupVerify"`.

`run-backup.ps1` takes the same `-MirrorDest` and `-Verify` options when run by hand.

Tailscale Funnel persists across reboots via `tailscale funnel --bg` + `tailscale up --unattended`, so no separate tunnel scheduled task is registered.

To remove all 4 tasks later (and clean up any legacy `PACE-CSE-Tunnel` task if present): `.\scripts\pc\register-tasks.ps1 -Unregister`.

### Restoring from Backup

1. Stop `PACE-CSE-Node` in Task Scheduler (`Stop-ScheduledTask -TaskName "PACE-CSE-Node"`).
2. Copy the desired `pace-cse-data-*` snapshot contents back into `DATA_DIR`. Use the newest snapshot: the server deletes day-old photos that the restored content does not use. Then copy the missing gallery photos back:
   ```powershell
   node scripts\backup-data.mjs --restore-gallery --dest "D:\pace-cse-backups" --data-dir <DATA_DIR>
   ```
   This reads `pace-cse-gallery-mirror` under `--dest`, skips photos listed in `gallery-deleted.json` and never overwrites a file. If the main backup drive is lost, use a `--mirror` destination as `--dest`: it has the same layout.
3. Start `PACE-CSE-Node` again (`Start-ScheduledTask -TaskName "PACE-CSE-Node"`).

---

## 6. Verify & Load Test

Start the registered tasks (or reboot to confirm boot startup), then run [`scripts/pc/check-status.ps1`](../scripts/pc/check-status.ps1) to inspect Task Scheduler state, Ollama models/`ollama ps`, the local Node backend, and Tailscale Funnel status (`tailscale funnel status`):

```powershell
.\scripts\pc\check-status.ps1
```

Run a concurrency load test directly against the PC using [`scripts/load-test.mjs`](../scripts/load-test.mjs) (passes `PC_SHARED_SECRET` from `.env` or environment variables via `--secret-env`, never on the command line):

```powershell
# Steady load matching OLLAMA_NUM_PARALLEL=2
node scripts/load-test.mjs --url http://127.0.0.1:8787 --concurrency 2 --requests 6 --secret-env PC_SHARED_SECRET

# Burst load exceeding local queue (observe fast 503s when queue fills)
node scripts/load-test.mjs --url http://127.0.0.1:8787 --concurrency 5 --requests 10 --secret-env PC_SHARED_SECRET
```

While the load test is running, open another terminal and run `ollama ps` to confirm `PROCESSOR` remains **`100% GPU`**.

---

## 7. If the PC Runs Linux

If the college PC runs Ubuntu/Linux instead of Windows:

1. Follow the `systemd` setup in [`docs/FACULTY_UPDATES.md`](./FACULTY_UPDATES.md) (Section 6) for `server/index.mjs`, setting `HOST=127.0.0.1`, `PORT=8787`, and the Section 3 `.env` variables above.
2. Configure Ollama's `systemd` drop-in (`systemctl edit ollama`) with:
   ```ini
   [Service]
   Environment="OLLAMA_HOST=127.0.0.1:11434"
   Environment="OLLAMA_NUM_PARALLEL=2"
   Environment="OLLAMA_MAX_LOADED_MODELS=1"
   ```
3. Install Tailscale on Linux, sign in (`sudo tailscale up`), enable MagicDNS/HTTPS and approve Funnel in the Tailscale admin console, and run once (after setting `PC_SHARED_SECRET` in `.env`): `sudo tailscale funnel --bg --https=443 http://127.0.0.1:8787` (persists across reboots; never forward `11434`). Use the resulting `https://<pc>.<tailnet>.ts.net` URL for `PC_BACKEND_URL` and `vercel.json`.
4. Schedule daily backups via `cron` (`02:30`) outside `DATA_DIR`:
   ```bash
   30 2 * * * /usr/bin/node /opt/pace-cse-website/scripts/backup-data.mjs --data-dir /var/lib/pace-cse/data --dest /var/backups/pace-cse --mirror /mnt/second-drive/pace-cse --keep 14
   30 3 1 * * /usr/bin/node /opt/pace-cse-website/scripts/backup-data.mjs --verify --data-dir /var/lib/pace-cse/data --dest /var/backups/pace-cse --mirror /mnt/second-drive/pace-cse
   ```
   Drop `--mirror` if there is no second destination. The second line checks the backups on the 1st of each month.
5. Verify `ollama ps` shows `100% GPU` under [`scripts/load-test.mjs`](../scripts/load-test.mjs).
