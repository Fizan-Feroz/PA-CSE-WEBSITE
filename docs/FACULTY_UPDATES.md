# PACE CSE Faculty Portal Updates — Setup & Operations Guide

The PACE CSE portal runs a host-neutral Node server ([`server/index.mjs`](../server/index.mjs)) using only Node.js built-in modules. Published updates, proposals, history, uploaded files, and the faculty allowlist are stored on disk under `DATA_DIR` and overlaid at runtime over the bundled defaults in [`src/data/content/`](../src/data/content/notices.json).

---

## 1. Architecture & Permissions

- **Base Content + Overlay**: Bundled JSON files in `src/data/content/` act as first-paint and offline defaults. Published updates are written to `DATA_DIR/content.json` and served at `GET /api/content`.
- **Pipeline**:
  1. Faculty signs in with Google on `/faculty` (`src/faculty/FacultyConsole.jsx`).
  2. Server verifies the Google ID token via Google's `tokeninfo` endpoint and checks `DATA_DIR/allowlist.json`.
  3. Gemini (`GEMINI_MODEL`) converts text or image/PDF attachments (up to 4 MB total) into structured JSON operations validated against [`shared/contentSchema.js`](../shared/contentSchema.js).
  4. Permissions are enforced strictly in [`server/lib/ops.mjs`](../server/lib/ops.mjs):
     - **Faculty (`role: "faculty"`)**: may propose and approve/undo their own **adds/edits** to `notices`, `events`, `timetables`, `projects`, and **only `materials`** updates on existing `courses`.
     - **HOD (`role: "hod"`)**: required for any `remove`, any `faculty` directory edit, any `collegeInfo` edit, adding courses, or changing course metadata other than `materials`, as well as approving/undoing other members' proposals.

---

## 2. Environment Variables

Create a `.env` file in the project root (git-ignored) or export variables in your process manager:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `8787` | HTTP port for [`server/index.mjs`](../server/index.mjs). |
| `DATA_DIR` | No | `./data` | Persistent directory for runtime JSON state, allowlist, and uploaded attachments. |
| `DIST_DIR` | No | `./dist` | Built Vite frontend directory served with SPA fallback. |
| `GOOGLE_CLIENT_ID` | Yes | — | Google OAuth 2.0 Web Client ID verified by the backend. |
| `VITE_GOOGLE_CLIENT_ID` | Yes (build) | — | Same Google OAuth 2.0 Web Client ID baked into the Vite frontend bundle. |
| `GEMINI_API_KEY` | Yes | — | Google AI Studio / Gemini API key for proposal drafting. |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` | Gemini model ID used with structured JSON output. |

> **Note:** Both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` must have the exact same value. Because Vite embeds `VITE_*` variables at build time, rebuild (`npm run build`) whenever `VITE_GOOGLE_CLIENT_ID` changes.

---

## 3. Creating a Google OAuth 2.0 Web Client ID

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select or create a project for PACE CSE.
2. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (so faculty can sign in with either `@pace.edu.in` Workspace accounts or personal Gmail accounts listed in the allowlist).
   - Set app name (e.g. `PACE CSE Faculty Desk`) and support email (`hod_cs@pace.edu.in`).
   - Publish the consent screen (or add all faculty emails as Test Users while in Testing mode).
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins**:
     - Local development: `http://localhost:5173` and `http://localhost:8787`
     - Production: `https://your-domain.edu.in` (exact scheme and host, no trailing slash)
   - Copy the generated **Client ID** (`...apps.googleusercontent.com`) into both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.

---

## 4. Getting a Gemini API Key

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and create an API key.
2. Set `GEMINI_API_KEY` in `.env` or your server environment. Keep `GEMINI_MODEL=gemini-3.8-flash` unless testing another Gemini model that supports `responseSchema`.
3. **Data handling reminder**: When using Gemini's free tier, submitted prompts and attachments may be used by Google per their free-tier terms. Faculty must not upload student marks, grades, or confidential personal records.

---

## 5. Seeding the Faculty & HOD Allowlist

The allowlist is stored only in `DATA_DIR/allowlist.json` and is never committed to git. Use [`scripts/seed-allowlist.mjs`](../scripts/seed-allowlist.mjs):

### Add or update one user

```bash
node scripts/seed-allowlist.mjs \
  --email hod_cs@pace.edu.in \
  --name "Dr. Sharmila Kumari M." \
  --role hod \
  --phone "+919876543210"
```

### Bulk seed from a local JSON file

Create a temporary file outside git (for example `allowlist.seed.json`, then delete it after seeding):

```json
[
  {
    "email": "hod_cs@pace.edu.in",
    "phone": "+919876543210",
    "name": "Dr. Sharmila Kumari M.",
    "role": "hod"
  },
  {
    "email": "faculty@pace.edu.in",
    "phone": "+919876543211",
    "name": "Prof. Anushree Raj",
    "role": "faculty"
  }
]
```

Run the seeder (add `--replace` to overwrite instead of merging by email):

```bash
node scripts/seed-allowlist.mjs --file allowlist.seed.json
```

### Inspect or remove entries

```bash
node scripts/seed-allowlist.mjs --list
node scripts/seed-allowlist.mjs --remove faculty@pace.edu.in
```

---

## 6. Local Development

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

## 7. Running on a VPS or College Server

The server requires Node.js 20+ (tested on Node 26) and a persistent local disk for `DATA_DIR`.

1. Install dependencies and build the frontend:

   ```bash
   npm ci
   VITE_GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com" npm run build
   ```

2. Seed `DATA_DIR/allowlist.json` (see Section 5).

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
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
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

## 8. HTTPS Reverse Proxy

Always terminate TLS in front of the Node server (Google Sign-In requires HTTPS in production). Allow at least a **6 MB** request body size so 4 MB base64 attachments succeed.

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

## 9. Backups & Recovery

Everything mutable lives inside `DATA_DIR`:

- `allowlist.json` — faculty & HOD access list
- `content.json` — live published collection overrides and current version number
- `proposals.json` — pending, published, and rejected proposals
- `history.json` — published audit log
- `snapshots.json` — pre-publish snapshots used for `undo`
- `files/` — uploaded PDFs and images served via `/api/files/:id`

### Automated Daily Backup (cron)

Add a daily backup script or root cron job (for example at 02:30):

```bash
30 2 * * * tar -czf /var/backups/pace-cse/data-$(date +\%F).tar.gz -C /var/lib/pace-cse data && find /var/backups/pace-cse -name 'data-*.tar.gz' -mtime +30 -delete
```

### Restoring from Backup

1. Stop the server so no writes occur during restore: `sudo systemctl stop pace-cse`
2. Extract the archive into `DATA_DIR` (preserving permissions for the service user).
3. Start the server: `sudo systemctl start pace-cse`

---

## 10. WhatsApp Cloud API Setup (Optional)

The server exposes `/api/whatsapp` ([`server/handlers/whatsapp.mjs`](../server/handlers/whatsapp.mjs) and [`server/lib/whatsapp.mjs`](../server/lib/whatsapp.mjs)) so allowlisted faculty and the HOD can draft portal updates by sending text, circular photos, or PDFs directly over WhatsApp.

### 10.1 Meta App & Business Number

1. Open [Meta for Developers](https://developers.facebook.com/), click **Create App**, choose **Business**, and add the **WhatsApp** product.
2. In **App Settings → Basic**, copy the **App Secret** (`WHATSAPP_APP_SECRET`). The server uses this to verify the `X-Hub-Signature-256` HMAC-SHA256 signature on every `POST /api/whatsapp` payload.
3. In **WhatsApp → API Setup**, note your **Phone Number ID** (`WHATSAPP_PHONE_NUMBER_ID`).
4. For production, create a **System User** in Meta Business Manager with `whatsapp_business_messaging` permission and generate a **permanent access token** (`WHATSAPP_TOKEN`). Meta's temporary test token expires after 24 hours.
5. Register phone numbers in `DATA_DIR/allowlist.json` with country code (e.g. `--phone "+919876543210"` via [`scripts/seed-allowlist.mjs`](../scripts/seed-allowlist.mjs)). Messages from numbers not found by `findUser({ phone })` receive a short refusal without invoking Gemini.

### 10.2 WhatsApp Environment Variables

Add these variables to `.env` or `/etc/pace-cse/env`:

| Variable | Required for WhatsApp | Description |
| --- | --- | --- |
| `WHATSAPP_TOKEN` | Yes | Permanent Meta Graph API Bearer token (`whatsapp_business_messaging`). |
| `WHATSAPP_PHONE_NUMBER_ID` | Yes | Business Phone Number ID from WhatsApp → API Setup. |
| `WHATSAPP_APP_SECRET` | Yes | Meta App Secret used for timing-safe `X-Hub-Signature-256` verification. |
| `WHATSAPP_VERIFY_TOKEN` | Yes | Secret string you choose and enter in Meta's webhook verification form. |

### 10.3 Webhook URL over HTTPS

Meta requires a **public HTTPS endpoint** with a valid CA-signed TLS certificate (self-signed certs are rejected; use Caddy or Nginx + Certbot from Section 8).

1. In Meta App Dashboard → **WhatsApp → Configuration → Webhook**, click **Edit**:
   - **Callback URL**: `https://cse.pace.edu.in/api/whatsapp` (your public HTTPS domain + `/api/whatsapp`)
   - **Verify token**: exact value of `WHATSAPP_VERIFY_TOKEN`
2. Click **Verify and save**. Meta issues a `GET /api/whatsapp?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...` handshake and expects the challenge string back as `200 text/plain`.
3. Under **Webhook fields**, subscribe to **`messages`**.
4. For local development without a public VPS, expose port `8787` over HTTPS with a tunnel (for example `cloudflared tunnel --url http://127.0.0.1:8787`) and point Meta's Callback URL to `<tunnel-url>/api/whatsapp`.

### 10.4 Behavior, Deduplication & Template Limitation

- **Fast 200 & Durable Dedupe**: `POST /api/whatsapp` verifies `X-Hub-Signature-256` against the raw body bytes, returns `200` immediately, and processes media downloads and Gemini drafting asynchronously. Processed message IDs are persisted in `DATA_DIR/whatsapp-dedupe.json` so Meta retries never duplicate proposals.
- **24-Hour Window & Template Limitation**: WhatsApp Cloud API only permits free-form text and interactive **Approve / Reject** reply buttons within **24 hours** of the sender's last inbound message. Sending an unsolicited proactive message to another user (such as pinging the HOD when a faculty member submits a change) outside an active 24-hour window requires pre-approved, paid **Meta Message Templates**.
- **Approval Flow**:
  - **Faculty-level proposals** (`notices`, `events`, `timetables`, `projects`, or `courses.materials` updates): the sender receives interactive **Approve** and **Reject** reply buttons directly in WhatsApp to confirm their own update.
  - **HOD-only proposals** (`remove`, `faculty`, `collegeInfo`, or non-`materials` `courses` changes): when sent by non-HOD faculty, no WhatsApp notification is sent to the HOD; the sender is told the proposal requires HOD approval and waits in the web queue at `/faculty`.
