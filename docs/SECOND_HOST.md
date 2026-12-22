# Bringing the Site Up on a Second Host

Runbook for moving the backend to another machine (a second college PC or a small rented server) when the college PC is down for long, from the latest backup. The public site on Vercel stays where it is; only the API rewrite moves.

Read [`PC_SETUP.md`](./PC_SETUP.md) (Windows) or [`FACULTY_UPDATES.md`](./FACULTY_UPDATES.md) Sections 6-8 (Linux) alongside this page. They have the full detail for each step below.

---

## What keeps working while the college PC is off

The Vercel deployment serves the built bundle, so with no backend at all:

| Keeps working | Stops working |
| :--- | :--- |
| Every public page, with the content that was in `src/data/` when the bundle was built | Faculty and HOD sign-in, and everything inside the faculty portal |
| `/lab`: code runners, simulators, SQL and guides run in the browser | Student portal sign-in (`/api/student-login`) and anything that needs it |
| The landing page's "Sign in with USN" picker (browser only, no server) | Uploads, circulars, proposals, the WhatsApp intake, and the Faculty Desk AI chat |
| Search | Anything faculty published through the portal after that build (it lives in `DATA_DIR/content.json`, served by `/api/content`); the page falls back to the bundled copy |
| | Gallery photos and uploaded files (`/api/files/...`) |
| | Feedback, registrations and alumni sign-up forms |

The student study assistant is a Vercel function ([`api/student-chat.js`](../api/student-chat.js)). When the PC does not answer, it uses Gemini on Vercel only if `STUDENT_GEMINI` is on and `GEMINI_API_KEY` is set there, within the daily caps; otherwise students see "temporarily unavailable".

---

## Before you start

- **One live host at a time.** The server keeps its data in one folder and is not built to sync two copies. Once the second host takes writes, do not let the college PC serve again with its old data (see [Switching back](#8-switching-back)).
- **You need the `.env` values.** Backups hold `DATA_DIR` only, not the repository's `.env`. Keep `FACULTY_AUTH_SECRET`, `PC_SHARED_SECRET` and `GEMINI_API_KEY` somewhere safe off the PC. With the same `FACULTY_AUTH_SECRET`, open faculty sessions keep working; with a new one, everyone signs in again (accounts and passwords are in the backup, so nothing is lost).
- **Find the latest backup.** Use the main backup drive if you can reach it, otherwise an off-site copy made with `--mirror` (second drive or Google Drive folder, see [`PC_SETUP.md`](./PC_SETUP.md) Section 5). Each holds dated `pace-cse-data-*` folders and `pace-cse-gallery-mirror`.
- The backups hold student records. Copy them only to a machine the department controls.

---

## 1. Install Node 24

- Windows: install Node.js 24 or a later LTS from nodejs.org (or `winget install OpenJS.NodeJS.LTS`), then check `node --version`.
- Linux: install Node 24 from NodeSource or your distribution, then check `node --version`.

Node 24 or later is required for the built-in `node:sqlite`.

## 2. Clone and build

```bash
git clone https://github.com/Fizan-Feroz/PA-CSE-WEBSITE.git pace-cse-website
cd pace-cse-website
npm ci
npm run build
```

## 3. Copy and check the backup

Copy the backup folder (the dated folders and `pace-cse-gallery-mirror`) onto the new machine, for example to `D:\pace-cse-backups` or `/var/backups/pace-cse`. Then check it before restoring:

```bash
node scripts/backup-data.mjs --verify --dest <backup-folder>
```

Every line should say `ok` and the summary `PASS`. If the newest backup fails, use the next mirror or the previous dated folder.

## 4. Restore `DATA_DIR`

Pick a data folder outside the repository, for example `C:\pace-cse-data` or `/var/lib/pace-cse/data`. Then, with no server running against it:

1. Copy the **contents** of the newest `pace-cse-data-*` folder into `DATA_DIR`. Use the newest one: the server deletes day-old photos that the restored content does not use.
2. Copy the gallery photos back:
   ```bash
   node scripts/backup-data.mjs --restore-gallery --dest <backup-folder> --data-dir <DATA_DIR>
   ```
   It skips photos listed in `gallery-deleted.json` and never overwrites a file.
3. On Linux, give the folder to the service user: `sudo chown -R www-data:www-data /var/lib/pace-cse`.

## 5. Set `.env`

Create `.env` in the repository root (Windows) or `/etc/pace-cse/env` with `chmod 600` (Linux systemd). Use [`PC_SETUP.md`](./PC_SETUP.md) Section 3 as the template and set at least:

```dotenv
PORT=8787
HOST=127.0.0.1
DATA_DIR=<DATA_DIR from step 4>
FACULTY_AUTH_SECRET=<same value as the college PC>
PC_SHARED_SECRET=<same value as the college PC and Vercel>
GEMINI_API_KEY=<key>
GEMINI_MODEL=gemini-3.8-flash
STUDENT_GEMINI_FALLBACK=off
```

Ollama is optional. A rented server without a GPU can skip it: leave the `OLLAMA_*` lines out and student chat falls through to Vercel's Gemini backup as described above. A second college PC with a GPU can follow [`PC_SETUP.md`](./PC_SETUP.md) Section 2.

## 6. Start the server

- Windows: register the boot tasks with [`scripts/pc/register-tasks.ps1`](../scripts/pc/register-tasks.ps1) as in [`PC_SETUP.md`](./PC_SETUP.md) Section 5 (preview with `-DryRun` first). This also sets up the daily backup and the backup check on the new machine; give it a `-BackupDest` on that machine.
- Linux: use the `systemd` unit in [`FACULTY_UPDATES.md`](./FACULTY_UPDATES.md) Section 6, and the backup `cron` lines in [`PC_SETUP.md`](./PC_SETUP.md) Section 7.

Check it locally:

```bash
curl http://127.0.0.1:8787/api/version
curl http://127.0.0.1:8787/api/content
```

`/api/version` answers with the commit the server runs. Only one Node process may use `DATA_DIR`.

## 7. Expose it and switch Vercel

Pick one:

- **Tailscale Funnel** (no open ports, works behind the college network): install Tailscale, sign in to the same tailnet, approve Funnel and HTTPS in the admin console, and run [`scripts/pc/enable-funnel.ps1`](../scripts/pc/enable-funnel.ps1) (Windows) or `sudo tailscale funnel --bg --https=443 http://127.0.0.1:8787` (Linux). Note the new `https://<machine>.<tailnet>.ts.net` address. Each machine gets its own address.
- **Reverse proxy** on a server with a public address and domain: Caddy or Nginx in front of `127.0.0.1:8787` with HTTPS, as in [`FACULTY_UPDATES.md`](./FACULTY_UPDATES.md) Section 7. Allow at least a 6 MB request body.

Never expose port `11434` (Ollama).

Then point the site at the new host:

1. In `vercel.json`, change the destination of the first rewrite (the one for `/api/:path(...)`) from the college PC's address to the new host, keeping `/api/:path*` on the end. Commit and push to `main`; Vercel redeploys.
2. In Vercel project settings, set `PC_BACKEND_URL` to the new `https://` origin (no trailing slash) and keep `PC_SHARED_SECRET` equal to the new host's `.env`. Redeploy so the student-chat function picks it up.
3. Open the site, sign in to `/faculty`, and check that the sidebar's version card shows a College PC commit.

## 8. Switching back

When the college PC is fixed:

1. Stop the server on the second host and take a backup there (`node scripts/backup-data.mjs --dest <folder>`).
2. On the college PC, with `PACE-CSE-Node` stopped, restore that backup into its `DATA_DIR` (step 4), then start `PACE-CSE-Node`.
3. Put the college PC's address back in `vercel.json` and `PC_BACKEND_URL`, push and redeploy.
4. Turn off Funnel or the proxy on the second host so it cannot take writes by mistake.
