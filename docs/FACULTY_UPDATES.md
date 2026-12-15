# PACE CSE Faculty Portal Updates — Setup & Operations Guide

The PACE CSE portal runs a host-neutral Node server ([`server/index.mjs`](../server/index.mjs)) using only Node.js 24+ built-in modules (including `node:sqlite`). Published updates, proposals, history, uploaded files, the faculty allowlist, and the activity log database (`portal.db`) are stored on disk under `DATA_DIR` and overlaid at runtime over the bundled defaults in [`src/data/content/`](../src/data/content/notices.json).

---

## 1. Architecture & Permissions

- **Base Content + Overlay**: Bundled JSON files in `src/data/content/` act as first-paint and offline defaults. Published updates are written to `DATA_DIR/content.json` and served at `GET /api/content`.
- **Pipeline**:
  1. Faculty signs in with a username and password on `/faculty` (`src/faculty/FacultyConsole.jsx`).
  2. Server checks the password against the salted `scrypt` hash in `DATA_DIR/allowlist.json` and issues a 12-hour session token. Five failed attempts lock that username for 15 minutes.
  3. Gemini (`GEMINI_MODEL`) converts text or image/PDF attachments (up to 4 MB total) into structured JSON operations validated against [`shared/contentSchema.js`](../shared/contentSchema.js).
  4. Permissions are enforced strictly using [`shared/permissions.js`](../shared/permissions.js) across auth, [`server/lib/ops.mjs`](../server/lib/ops.mjs), [`server/lib/pipeline.mjs`](../server/lib/pipeline.mjs), and [`server/lib/whatsapp.mjs`](../server/lib/whatsapp.mjs):
     - **Faculty (`role: "faculty"`)**: may propose and approve/undo their own **adds/edits** to `notices`, `events`, `timetables`, `projects`, `guides`, and **only `materials`** updates on existing `courses` (`content.submit`, `content.approveOwn`).
     - **HOD (`role: "hod"`)**: holds all permissions (`accounts.manage`, `logs.viewAll`, `content.submit`, `content.approveOwn`, `content.approveAll`), including any `remove`, `faculty` directory edit, `collegeInfo` edit, adding courses, changing course metadata other than `materials`, managing accounts, and viewing all logs.
     - **Coordinator (`role: "coordinator"`)**: submit only (`content.submit`). May sign in, fill the submission forms (`POST /api/submit`), draft by chat or WhatsApp, list their own proposals and published updates, and read their own log. Never approves, rejects or undoes; has no access to accounts, students, assignments or class teachers; cannot be picked as class teacher or course faculty; extra permissions are ignored. Under the existing rules faculty approve only their own proposals, so a coordinator's proposal waits for the HOD or a `content.approveAll` holder.
     - **Extra Grantable Permissions**: HOD may grant individual accounts `logs.viewAll` (view all activity logs) or `content.approveAll` (approve/reject/undo anyone's proposals including HOD-level changes via web or WhatsApp). `accounts.manage` is never grantable to non-HOD accounts.
     - **Disabled Accounts & Forced Password Change**: Accounts with `active: false` are blocked (`401` on login, `403` on all authenticated routes, pipeline calls, and WhatsApp). Accounts with `mustChangePassword: true` may only call `GET /api/me` and `POST /api/me/password`; all other authenticated routes return `403 { code: "PASSWORD_CHANGE_REQUIRED" }`.

---

## 2. Environment Variables

Create a `.env` file in the project root (git-ignored) or export variables in your process manager:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `8787` | HTTP port for [`server/index.mjs`](../server/index.mjs). |
| `HOST` | No | unset (all interfaces) | Listen address for [`server/index.mjs`](../server/index.mjs) (set to `127.0.0.1` when behind a local tunnel or reverse proxy). |
| `DATA_DIR` | No | `./data` | Persistent directory for runtime JSON state, allowlist, and uploaded attachments. |
| `DIST_DIR` | No | `./dist` | Built Vite frontend directory served with SPA fallback. |
| `FACULTY_AUTH_SECRET` | Yes in production | random per start | Long random string that signs sessions. Without it, everyone is signed out on each restart. |
| `GEMINI_API_KEY` | Yes | — | Google AI Studio / Gemini API key for proposal drafting. |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` | Gemini model ID used with structured JSON output. |
| `GALLERY_LIMIT_MB` | No | `1024` | Total disk space for gallery photos and thumbnails. Uploads get `507` when it is full. |
| `GALLERY_USER_LIMIT_MB` | No | 20% of `GALLERY_LIMIT_MB` | Gallery space for the photos of one faculty member or coordinator, never more than the total. The HOD is limited only by the total. Photos uploaded before this limit existed are not counted. |

---

### Student chat on the college PC

Setting `OLLAMA_URL` or `OLLAMA_MODEL` makes `server/` answer student questions with a local Ollama model. On the college PC (`PC_SHARED_SECRET` set), `POST /api/student-chat` requires a matching `x-pc-secret` header (`403` if missing or invalid), `STUDENT_GEMINI_FALLBACK` defaults to `off` so student questions never go to Gemini from the PC even though `GEMINI_API_KEY` remains set for the Faculty Desk, and queue-full, timed-out, or failed local runs return a fast `503` so Vercel's `/api/student-chat` can fall back to Gemini. Without Ollama settings and without `PC_SHARED_SECRET`, local dev falls back to Gemini directly as before.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PC_SHARED_SECRET` | unset | Shared secret checked against `x-pc-secret` (`403` if missing/bad). Setting this also defaults `STUDENT_GEMINI_FALLBACK` to `off`. |
| `STUDENT_GEMINI_FALLBACK` | `off` if `PC_SHARED_SECRET` is set, else `on` | Whether `server/` may fall back to Gemini (`on` \| `off`). Keep `off` on the college PC so student queries never use the PC's `GEMINI_API_KEY`. |
| `HOST` | unset (all interfaces) | Listen address for `server.listen` (e.g. `127.0.0.1` behind a tunnel/proxy). |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama address. |
| `OLLAMA_MODEL` | `qwen3:8b` | Model to run (`ollama pull qwen3:8b`). |
| `LOCAL_MAX_CONCURRENT` | `2` | Questions the model answers at once. Keep equal to `OLLAMA_NUM_PARALLEL`. **Note: 2 parallel must be confirmed on the 8 GB card** (fall back to `1` if VRAM or latency degrades). |
| `LOCAL_QUEUE_MAX` | `2` | Questions that may wait for the model before returning fast `503` (or overflowing when `STUDENT_GEMINI_FALLBACK=on`). |
| `LOCAL_QUEUE_WAIT_MS` | `10000` | Longest wait in queue (ms) before returning `503` (or falling back). |
| `LOCAL_TIMEOUT_MS` | `40000` | Max wait (ms) for one Ollama answer before aborting and returning `503`. |
| `LOCAL_COOLDOWN_MS` | `30000` | How long (ms) a failed model is skipped with fast `503` (or fallback). |

---

## 3. Getting a Gemini API Key

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and create an API key.
2. Set `GEMINI_API_KEY` in `.env` or your server environment. Keep `GEMINI_MODEL=gemini-3.8-flash` unless testing another Gemini model that supports `responseSchema`.
3. **Data handling reminder**: When using Gemini's free tier, submitted prompts and attachments may be used by Google per their free-tier terms. Faculty must not upload student marks, grades, or confidential personal records.

---

## 4. Adding Faculty & HOD Accounts

Each person has their own username and password. Accounts live only in `DATA_DIR/allowlist.json` (passwords hashed, never committed to git). Use [`scripts/seed-allowlist.mjs`](../scripts/seed-allowlist.mjs):

```bash
node scripts/seed-allowlist.mjs --username hod --name "Dr. Sharmila Kumari M." --role hod --phone "+919876543210"
```

It asks for the password on screen (at least 8 characters, not shown). `--phone` is only needed for WhatsApp. Run the same command again to change a password, name, phone, or role — re-running for an existing username preserves `active`, `permissions`, `directoryId`, and `createdAt`, and increments `pwVersion` so older session tokens stop working.

```bash
node scripts/seed-allowlist.mjs --list
node scripts/seed-allowlist.mjs --remove hod
```

To add many at once, put `[{ "username", "name", "role", "password", "phone" }]` in a temporary file outside git, run `node scripts/seed-allowlist.mjs --file <that file>`, then delete it.

### 4.1 Account API

Once at least one HOD account exists, accounts are managed through `/api/me*` and `/api/accounts*` (all authenticated endpoints require `Authorization: Bearer <token>`, never return `passwordHash` or `pwVersion`, and return `PublicAccount` objects including `effectivePermissions`):

| Endpoint | Permission | Purpose |
| --- | --- | --- |
| `POST /api/faculty-login` | Public | Sign in with `{ username, password }` -> `{ token, user }`. Returns `401` identically for bad password, unknown user, `active: false`, or a role that cannot sign in (only `hod`, `faculty` and `coordinator` can). Rate-limited after 5 failed attempts per username (15 min). |
| `POST /api/submit` | `content.submit` (HOD, faculty, coordinator) | `{ ops, note? }` -> `{ proposal, canApprove }`. `ops` is 1 to 20 operations `{ op: "add"\|"update"\|"remove", collection: "notices"\|"events", id, fields }`; `note` is at most 1000 characters. Creates a pending proposal (`source: "form"`, same checks, preview, `needsRole` and log as AI drafts) and does not publish; publish with `POST /api/decide { action: "approve", id }` when `canApprove`. `400` for invalid input, `403` if not allowed. |
| `GET /api/me` | Signed-in user | Returns `{ user: PublicAccount }` (allowed even when `mustChangePassword` is true). |
| `POST /api/me/password` | Signed-in user | Change own password `{ currentPassword, newPassword }` (`8..200` chars, must differ). Wrong current returns `403` (rate-limited). Clears `mustChangePassword`, bumps `pwVersion` (invalidating older tokens), and returns `{ token, user }`. |
| `GET /api/accounts` | `accounts.manage` | Lists all accounts (`{ accounts: PublicAccount[] }`). |
| `POST /api/accounts` | `accounts.manage` | Creates an account `{ username, name, role, phone?, directoryId?, permissions? }` with `mustChangePassword: true` and a random `>= 12`-char `temporaryPassword` shown once (`201 { account, temporaryPassword }`, `409` on duplicate username). |
| `PATCH /api/accounts` | `accounts.manage` | Updates `{ username, name?, role?, phone?, directoryId?, permissions?, active? }` (`400` on unknown fields, `409` if it would leave zero active HODs inside `store.transact`). |
| `POST /api/accounts/reset` | `accounts.manage` | Resets `{ username }` with a new one-time `temporaryPassword`, sets `mustChangePassword: true`, and bumps `pwVersion` (`200 { account, temporaryPassword }`). Accounts are never deleted via HTTP — disable them with `active: false`. |

### 4.2 Activity Log (`DATA_DIR/portal.db`)

[`server/lib/activity.mjs`](../server/lib/activity.mjs) stores audit events in `DATA_DIR/portal.db` via Node's built-in `node:sqlite` (`:memory:` when no `dataDir` is configured) with automatic 12-month retention. Log write failures are printed to the server console without failing the underlying request.

- **Tracked actions**: `login`, `login.failed` (records username only if the account exists, otherwise `"(unknown)"`), `password.change`, `account.create`, `account.update`, `account.reset`, `proposal.submit`, `proposal.approve`, `proposal.reject`, `proposal.undo`, `student.login`, `student.login.failed`, `student.password.change`, `student.import`, `student.update`, `student.reset`, `assignment.set`, `classteacher.set`, `material.download`, `gallery.upload`, `gallery.delete`. A student's actor is `student:<usn>` in lower case.
- **Never logged**: passwords, temporary passwords, `passwordHash`, session tokens, proposal message text, or IP addresses.
- **Query endpoint**: `GET /api/logs?actor=&action=&from=&to=&limit=&before=` returns `{ entries, nextBefore }` newest first (`limit` default `50`, max `200`; `before` is an `id` cursor; `from`/`to` are inclusive ISO dates). Without `logs.viewAll`, `actor` is always forced to the caller, except that a class teacher may ask for `student:<usn>` of a student in their own class.

### 4.3 Photo Gallery

Albums are the `gallery` collection, published through the same proposal and approval steps as other content; the HOD approves every change. The browser resizes each photo to JPEG before uploading it.

| Route | Who | Description |
| --- | --- | --- |
| `POST /api/uploads` | HOD, faculty, coordinator | `{ name, data, thumb }` (base64 JPEG; photo at most 2 MB, thumbnail at most 200 KB) -> `{ id, url, thumbUrl }`. At most 200 uploads per person per hour (`429`); `507` when the gallery is full or the uploader's own storage limit is reached. |
| `DELETE /api/uploads` | HOD only | `{ id }`. For photo removal requests: deletes both files at once, removes the photo from published albums and from undo snapshots (an album left empty is removed). **This cannot be undone.** |
| `POST /api/submit` | HOD, faculty, coordinator | Also accepts `gallery` add, update and remove. Every photo must be an uploaded file. |

- Photos are stored in `DATA_DIR/gallery/` under random names and served by `GET /api/files/<id>`. Anyone who has the address can open a photo, including one waiting for approval.
- An upload that no published content, pending proposal, history or undo snapshot mentions is deleted after 24 hours. The server checks at start and then hourly.
- Browsers may keep a deleted photo cached for up to one hour.

### 4.4 Classes and Students

Teaching assignments, class teachers and student profiles live only in `DATA_DIR/portal.db` ([`server/lib/students.mjs`](../server/lib/students.mjs)). They are never written to `content.json` or sent to any AI. Assignments and class teachers belong to the current term (for example `2026-odd`), so they are entered again each term; until then only an account with `students.manageAll` can move students into their new sections.

Session tokens are either faculty or student tokens, and each is rejected on the other's routes.

**Staff routes** (faculty token; coordinators get `403` on all of them):

| Route | Who | Description |
| --- | --- | --- |
| `GET /api/assignments` | HOD or faculty | `{ term, assignments: [{ section, courseCode, title, scheme, faculty, facultyName }], classTeachers: [{ section, faculty, facultyName }], faculty: [{ username, name }] }` |
| `PUT /api/assignments` | `classes.manage` | `{ section, courseCode, faculty }`, semesters 3-8; `faculty: ""` removes. Returns the same body as `GET /api/assignments`. |
| `PUT /api/class-teachers` | `classes.manage` | `{ section, faculty }`; `""` removes. Returns the same body as `GET /api/assignments`. |
| `GET /api/students?section=` | `students.manageAll` or class teacher | `{ students: [{ usn, name, section, scheme, active, mustChangePassword }] }`. A class teacher sees only their own classes. |
| `POST /api/students/import` | `students.manageAll` or class teacher of `section` | `{ section, scheme?, students: [{ usn, name }] }`, at most 100 rows. Returns `{ created: [{ usn, name, temporaryPassword }], updated: [{ usn, name }], errors: [{ row, usn, error }] }` (`row` counts from 1). Existing students keep their password. |
| `PATCH /api/students` | As above, judged by the student's current section | `{ usn, name?, section?, active? }` -> `{ student }` |
| `POST /api/students/reset` | As above | `{ usn }` -> `{ student, temporaryPassword }`. Also clears the sign-in waiting time. |

Temporary passwords appear only in these replies. Print or hand them over at once; a lost one needs a reset.

**Student routes:**

| Route | Description |
| --- | --- |
| `POST /api/student-login` | `{ usn, password }` -> `{ token, student }`. The same `401` for an unknown USN, wrong password or disabled student. |
| `GET /api/student/me` | `{ student: { usn, name, section, semester, scheme, mustChangePassword } }` |
| `POST /api/student/me/password` | `{ currentPassword, newPassword }` -> `{ token, student }` |
| `GET /api/student/logs?limit&before` | The student's own entries: `{ entries, nextBefore }` |
| `POST /api/student/events` | `{ action: "material.download", target }` (at most 200 characters; 60 per 10 minutes) -> `{ ok: true }` |

Until the temporary password is changed, only `me` and `me/password` work (`403 { code: "PASSWORD_CHANGE_REQUIRED" }`). After 5 failed sign-ins for a USN the wait is 30 seconds, doubling up to 15 minutes (`429` with `Retry-After`). After 200 failures across all USNs within 10 minutes, all student sign-ins pause until the window passes.

**Course materials:** an account without `content.approveAll` can only submit or approve changes to courses assigned to it this term. This is on when the server is started with `node server/index.mjs`.

---

## 5. Local Development

In two terminals:

1. Start the API server (`http://localhost:8787`):

   ```bash
   npm start
   ```

2. Start Vite (`http://localhost:5173`), which proxies `/api/*` to `http://localhost:8787` via [`vite.config.js`](../vite.config.js):

   ```bash
   npm run dev
   ```

Open `http://localhost:5173/faculty` in the browser to test sign-in, proposals, approvals, and undo.

---

## 6. Running on a VPS or College Server

The server requires Node.js 24+ (required for built-in `node:sqlite`; tested on Node 26) and a persistent local disk for `DATA_DIR`.

1. Install dependencies and build the frontend:

   ```bash
   npm ci
   npm run build
   ```

2. Seed `DATA_DIR/allowlist.json` (see Section 4).

3. Configure a `systemd` service (for example `/etc/systemd/system/pace-cse.service`):

   ```ini
   [Unit]
   Description=PACE CSE Portal Server
   After=network.target

   [Service]
   Type=simple
   User=www-data
   WorkingDirectory=/opt/pace-cse-website
   EnvironmentFile=/etc/pace-cse/env
   ExecStart=/usr/bin/node /opt/pace-cse-website/server/index.mjs
   Restart=always
   RestartSec=5

   [Install]
   WantedBy=multi-user.target
   ```

   Store secrets in `/etc/pace-cse/env` (`chmod 600`):

   ```dotenv
   PORT=8787
   DATA_DIR=/var/lib/pace-cse/data
   FACULTY_AUTH_SECRET=replace-with-a-long-random-string
   GEMINI_API_KEY=your-gemini-api-key
   GEMINI_MODEL=gemini-3.8-flash
   ```

   Enable and start:

   ```bash
   sudo mkdir -p /var/lib/pace-cse/data
   sudo chown -R www-data:www-data /var/lib/pace-cse
   sudo systemctl enable --now pace-cse
   ```

> **Single-instance note:** [`server/lib/store.mjs`](../server/lib/store.mjs) serializes writes using an in-process mutex and atomic temp+rename writes. Run **one** Node worker process per `DATA_DIR` (do not run multiple replicas against the same `DATA_DIR`).

---

## 7. HTTPS Reverse Proxy

Always terminate TLS in front of the Node server (passwords must not travel over plain HTTP). Allow at least a **6 MB** request body size so 4 MB base64 attachments succeed.

### Option A: Caddy (automatic Let's Encrypt HTTPS)

```caddyfile
cse.pace.edu.in {
  request_body {
    max_size 6MB
  }
  reverse_proxy 127.0.0.1:8787
}
```

### Option B: Nginx + Certbot

```nginx
server {
    listen 80;
    server_name cse.pace.edu.in;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name cse.pace.edu.in;

    ssl_certificate     /etc/letsencrypt/live/cse.pace.edu.in/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/cse.pace.edu.in/privkey.pem;

    client_max_body_size 6m;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 8. Backups & Recovery

Everything mutable lives inside `DATA_DIR`:

- `allowlist.json` — faculty & HOD access list
- `portal.db` — SQLite activity log (`node:sqlite`, WAL mode when open)
- `content.json` — live published collection overrides and current version number
- `proposals.json` — pending, published, and rejected proposals
- `history.json` — published audit log
- `snapshots.json` — pre-publish snapshots used for `undo`
- `files/` — uploaded PDFs and images served via `/api/files/:id`
- `gallery/` — gallery photos and thumbnails
- `gallery-deleted.json` — ids of deleted photos, so the backup copy drops them too
- `gallery-owners.json` — who uploaded each photo, for the per-person storage limit

### Automated Daily Backup

Use [`scripts/backup-data.mjs`](../scripts/backup-data.mjs) (which copies `DATA_DIR`, snapshots `portal.db` safely with SQLite `VACUUM INTO` without copying live `portal.db`/`-wal`/`-shm` files, and prunes old snapshots):

Gallery photos are not copied into each dated folder. One shared copy is kept in `<dest>/pace-cse-gallery-mirror/`: new photos are added, and a photo is removed only after the server has deleted it.

```bash
30 2 * * * /usr/bin/node /opt/pace-cse-website/scripts/backup-data.mjs --data-dir /var/lib/pace-cse/data --dest /var/backups/pace-cse --keep 14
```

### Restoring from Backup

1. Stop the server so no writes occur during restore: `sudo systemctl stop pace-cse`
2. Extract the archive into `DATA_DIR` (preserving permissions for the service user).
   Use the newest snapshot: the server deletes day-old photos that the restored content does not use.
   Then copy the missing gallery photos back, before starting the server:
   ```bash
   node scripts/backup-data.mjs --restore-gallery --dest /var/backups/pace-cse --data-dir /var/lib/pace-cse/data
   ```
   This reads `pace-cse-gallery-mirror/` under `--dest`, skips photos listed in `gallery-deleted.json` and never overwrites a file. Run it as the service user.
3. Start the server: `sudo systemctl start pace-cse`

---

## 9. WhatsApp Cloud API Setup (Optional)

The server exposes `/api/whatsapp` ([`server/handlers/whatsapp.mjs`](../server/handlers/whatsapp.mjs) and [`server/lib/whatsapp.mjs`](../server/lib/whatsapp.mjs)) so allowlisted faculty, the HOD and coordinators can draft portal updates by sending text, circular photos, or PDFs directly over WhatsApp.

### 9.1 Meta App & Business Number

1. Open [Meta for Developers](https://developers.facebook.com/), click **Create App**, choose **Business**, and add the **WhatsApp** product.
2. In **App Settings → Basic**, copy the **App Secret** (`WHATSAPP_APP_SECRET`). The server uses this to verify the `X-Hub-Signature-256` HMAC-SHA256 signature on every `POST /api/whatsapp` payload.
3. In **WhatsApp → API Setup**, note your **Phone Number ID** (`WHATSAPP_PHONE_NUMBER_ID`).
4. For production, create a **System User** in Meta Business Manager with `whatsapp_business_messaging` permission and generate a **permanent access token** (`WHATSAPP_TOKEN`). Meta's temporary test token expires after 24 hours.
5. Register phone numbers in `DATA_DIR/allowlist.json` with country code (e.g. `--phone "+919876543210"` via [`scripts/seed-allowlist.mjs`](../scripts/seed-allowlist.mjs)). Messages from numbers not found by `findUser({ phone })` receive a short refusal without invoking Gemini.

### 9.2 WhatsApp Environment Variables

Add these variables to `.env` or `/etc/pace-cse/env`:

| Variable | Required for WhatsApp | Description |
| --- | --- | --- |
| `WHATSAPP_TOKEN` | Yes | Permanent Meta Graph API Bearer token (`whatsapp_business_messaging`). |
| `WHATSAPP_PHONE_NUMBER_ID` | Yes | Business Phone Number ID from WhatsApp → API Setup. |
| `WHATSAPP_APP_SECRET` | Yes | Meta App Secret used for timing-safe `X-Hub-Signature-256` verification. |
| `WHATSAPP_VERIFY_TOKEN` | Yes | Secret string you choose and enter in Meta's webhook verification form. |

### 9.3 Webhook URL over HTTPS

Meta requires a **public HTTPS endpoint** with a valid CA-signed TLS certificate (self-signed certs are rejected; use Caddy or Nginx + Certbot from Section 7).

1. In Meta App Dashboard → **WhatsApp → Configuration → Webhook**, click **Edit**:
   - **Callback URL**: `https://cse.pace.edu.in/api/whatsapp` (your public HTTPS domain + `/api/whatsapp`)
   - **Verify token**: exact value of `WHATSAPP_VERIFY_TOKEN`
2. Click **Verify and save**. Meta issues a `GET /api/whatsapp?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...` handshake and expects the challenge string back as `200 text/plain`.
3. Under **Webhook fields**, subscribe to **`messages`**.
4. For local development without a public VPS, expose port `8787` over HTTPS with a tunnel (for example `cloudflared tunnel --url http://127.0.0.1:8787`) and point Meta's Callback URL to `<tunnel-url>/api/whatsapp`.

### 9.4 Behavior, Deduplication & Template Limitation

- **Fast 200 & Durable Dedupe**: `POST /api/whatsapp` verifies `X-Hub-Signature-256` against the raw body bytes, returns `200` immediately, and processes media downloads and Gemini drafting asynchronously. Processed message IDs are persisted in `DATA_DIR/whatsapp-dedupe.json` so Meta retries never duplicate proposals.
- **24-Hour Window & Template Limitation**: WhatsApp Cloud API only permits free-form text and interactive **Approve / Reject** reply buttons within **24 hours** of the sender's last inbound message. Sending an unsolicited proactive message to another user (such as pinging the HOD when a faculty member submits a change) outside an active 24-hour window requires pre-approved, paid **Meta Message Templates**.
- **Approval Flow**:
  - **Faculty-level proposals** (`notices`, `events`, `timetables`, `projects`, or `courses.materials` updates): the sender receives interactive **Approve** and **Reject** reply buttons directly in WhatsApp to confirm their own update.
  - **HOD-only proposals** (`remove`, `faculty`, `collegeInfo`, or non-`materials` `courses` changes): when sent by non-HOD faculty, no WhatsApp notification is sent to the HOD; the sender is told the proposal requires HOD approval and waits in the web queue at `/faculty`.
