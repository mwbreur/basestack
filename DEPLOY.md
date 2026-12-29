# Hosting / deployment guide — putting BaseStack on a server

Two situations, one core setup. Read **Part 0**, then pick your situation:

- **A.** You bought hosting from a company (a "webhosting" package) and they give you SSH access.
- **B.** There's already a webserver running (your own VPS, or a machine at the shop/office) and you set it up yourself.

If you've never used SSH before: open Terminal (Mac) / Command Prompt→`ssh` (Windows, or use PuTTY), then
`ssh username@your-server-ip` — the host company told you these three things. Type `yes` when it asks "are you sure?" the first time. Everything from **Part 1** onwards happens *on that server*, typed into that SSH window.

---

## Part 0 — before anything: what you need

1. **SSH access** to the server (host A gives it to you; host B is your own machine).
2. **The domain name** you'll use (e.g. `moto.example.nl`). In the hosting panel or your registrar's DNS settings, create an **A record** pointing `@` (or `www`) at the server's IP address. Changes usually work within minutes, max 24h.
3. **A GitHub token** to pull the (private) code: github.com → your avatar → Settings → Developer settings → Personal access tokens → Tokens (classic) → **Generate new token** → check only the `repo` box → copy it. You'll paste it once as a password below; *the terminal shows nothing while you type passwords — that's normal.*

## Part 1 — core setup (identical for situation A and B)

Run these **on the server**, in order:

**1.1 — get Node.js on the server (supported LTS: v22, v24 or v26).** The current better-sqlite3 dependency requires Node.js 22 or newer. Check first: `node --version`
- If it prints v22.x, v24.x or v26.x → skip to 1.2.
- Debian/Ubuntu with admin rights (installs Node 22 LTS):
  ```
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
  ```
- No admin rights / other Linux: download the "Linux Binaries (x64)" `.tar.gz` from [nodejs.org](https://nodejs.org) over `scp`/winSCP, extract it in your home folder, and add this line to the bottom of `~/.bashrc` (then run `source ~/.bashrc`):
  ```
  export PATH=$HOME/node-v22-linux-x64/bin:$PATH
  ```

**1.2 — copy the code:**
```
cd ~                      # or any folder you like; /srv or /home/yourusername are common
git clone https://github.com/mwbreur/basestack.git
cd basestack
```
When asked for Username: your GitHub username. For Password: **paste the token** from Part 0 step 3 (not your account password).

**1.3 — secrets & config.** Create the file `.env.local` in the project folder with exactly these lines (fill in your real domain):
```
SESSION_SECRET=<paste output of: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))">
NEXT_PUBLIC_ORIGIN=https://your-domain.tld
COOKIE_SECURE=true
WEBAUTHN_RP_ID=your-domain.tld
```
(`WEBAUTHN_RP_ID` only matters if you use passkeys; harmless otherwise.)

**1.4 — install, seed, set your own password:**
```
npm ci                     # reproducible install from package-lock.json; wait for the prompt
npm run seed               # creates owner account 'eigenaar' + demo content (safe to re-run)
node scripts/setpassword.mjs eigenaar 'choose-a-real-password'
```
The seeded demo bikes/jobs are normal data — delete them from the admin panel like you would any record.

**1.5 — build & start:**
```
npm run build             # 2-4 min
npm start                 # temporary test: does it answer? open http://localhost:3000 on the server itself
```
Press `Ctrl+C` once it works — in Part 2 we make it permanent.

## Part 2A — situation A: the hosting company runs it for you

Most managed hosts have a control panel (cPanel / Plesk / their own). Look for one of these:
- **"Node.js" / "Application Manager" / "Passenger"** section → create an app pointing at this folder, start command `npm start`, port `3000`. Done — skip to Part 3.
- **No Node option?** Ask their support one question: *"Can I run a long-running Node process on port 3000, and will it be restarted if it crashes?"* If yes → they'll tell you how (often just an SSH control panel toggle or a `@reboot` cron entry).
- **Last resort (no systemd, no app manager):** add one line to the server's crontab (`crontab -e` → add → save; replace `yourusername` with your SSH username):
  ```
  @reboot cd /home/yourusername/basestack && /usr/bin/npm start >> $HOME/basestack.log 2>&1
  ```
  (If step 1.1 used the *no-admin-rights* tarball fallback, run `which npm` first and use that exact path instead of `/usr/bin/npm`.) Or simply ask support to add `cd ~/basestack && npm start` to their startup script.

## Part 2B — situation B: you have your own running server

**Make it survive restarts and crashes** (as root or with sudo):
```
sudo tee /etc/systemd/system/basestack.service > /dev/null <<'EOF'
[Unit]
Description=BaseStack node site
After=network.target

[Service]
WorkingDirectory=/home/yourusername/basestack
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=10
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now basestack
```
(Replace the path with wherever you cloned in step 1.2. Check it: `systemctl status basestack` → should say `active (running)`; logs: `journalctl -u basestack -f`.)

**If the server has less than ~2 GB RAM**, the build can fail — add a swap file once:
```
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## Part 2C — variant: the app must live under a sub-path (e.g. https://domain.tld/yoursite/)

Shared hosting where one domain serves several sites, or a server that maps `/yoursite/` → this folder:

1. In `.env.local` add two lines (the sub-path part **including the leading slash, no trailing slash**):
   ```
   BASE_PATH=/yoursite
   NEXT_PUBLIC_ORIGIN=https://your-domain.tld/yoursite
   ```
2. `npm run build && npm start` — a dev server is not enough: the built app reads `BASE_PATH` at runtime and prefixes every page, redirect, middleware and asset URL with it. (Older versions of this app broke under sub-paths; fixed in commit `dad6633`.)
3. Verify from the server itself: `curl -sI http://localhost:3000/yoursite/` must answer **200** (not 307/404).

Everything else (Parts 1, 3) stays the same — only the two env lines change.

Shared-hosting caveat: your host's own reverse proxy may cap request bodies (nginx `client_max_body_size`, Apache `LimitRequestBody`, platform settings). The trade-in form accepts up to 6 photos (~48 MB aggregate); if uploads fail with a proxy error before the app responds, raise that limit to match.

## Part 3 — HTTPS (the padlock)

### Session-cookie transport

BaseStack supports direct HTTP access for trusted local/LAN installations. When `COOKIE_SECURE` is unset, the session cookie follows the request's `X-Forwarded-Proto` value when present; without that header it is not marked `Secure` so browsers can send it back over direct HTTP.

**Do not expose an HTTP-only admin login to an untrusted network.** On plain HTTP, an on-path observer can capture and replay the session cookie. `HttpOnly` prevents JavaScript access; it does not encrypt network traffic.

For an internet-facing deployment, terminate TLS at your reverse proxy and set `COOKIE_SECURE=true` in the application environment (as shown in Part 1.3). The proxy must send `X-Forwarded-Proto: https`. If you deliberately use direct HTTP on an isolated LAN, understand that admin credentials and session cookies are not protected in transit; restrict network access accordingly. Do not set `COOKIE_SECURE=true` for a direct-HTTP deployment unless clients actually connect over HTTPS, because browsers will withhold Secure cookies on HTTP.

**If your host offers "Let's Encrypt / free SSL" in the panel** (most do): click it for your domain. Done.

### Client identity for public forms

Run production through `npm start` (server.mjs). The HTTP server uses the socket peer by default and ignores supplied forwarding headers. Running plain `next start` or the development server bypasses this request context and shares a fallback quota.

For the single-host nginx example below, set these variables in the service environment before starting the process:

```
BASESTACK_BIND_HOST=127.0.0.1
BASESTACK_TRUSTED_PROXY=127.0.0.1
```

Only trust an address exclusively controlled by your proxy. With Docker, bind to the private bridge gateway and set the trusted peer to the nginx container IP. Keep that address stable and recheck it after recreating containers. Restrict access to the backend port. The proxy must replace X-Real-IP with the connecting address and discard incoming forwarding chains. A missing or malformed address falls back to the socket peer. Never enable proxy trust on a shared or untrusted host. With an upstream CDN, configure nginx real-IP processing only for verified edge ranges before using the resulting remote address.

Visitors sharing a public IP share a form quota. SQLite stores only keyed address digests for these counters. Traffic prunes expired windows after at least an hour. All three public forms (`contact`, `inkoop`, `nieuwsbrief`) also enforce a form-wide `globalMax` circuit breaker ceiling (`10×` the per-client quota).

**Otherwise, with nginx already installed on the server** (ask support or check `nginx -v`) — this file proxies port 80/443 to your app:
```
sudo tee /etc/nginx/sites-available/basestack <<'EOF'
server {
    server_name your-domain.tld;
    # Must be >= the app's own cap (50mb in next.config.ts) or photo uploads
    # get rejected by the proxy before Next.js ever sees them. Issue #11.
    client_max_body_size 55m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header CF-Connecting-IP "";
        proxy_set_header Forwarded "";
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF
sudo ln -s /etc/nginx/sites-available/basestack /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d your-domain.tld    # installs the certificate + auto-renews
```
(Tip: you can also let Caddy handle reverse-proxy + HTTPS automatically in one command: `caddy reverse-proxy --from your-domain.tld --to :3000`.)

## Part 4 — post-launch checklist (5 minutes, do all of them)

1. Open `https://your-domain.tld` — the public site should load with a padlock.
2. Log in at `/admin/login` with the **new** password you set in 1.4.
3. **Backups — the entire site is one folder + these three things:**
   ```
   tar czf ~/basestack-backup-$(date +%F).tgz data uploads .env.local
   ```
   Copy that file off the server regularly (scp to your laptop, or a sync tool). If the disk dies this is everything. **Do this before real traffic.**
4. Test that a recovery works: on a second folder/machine, untar the backup + **`npm ci` + `npm run build` + `npm start`** — the site comes back exactly as it was.
5. **Write down somewhere** (a paper handover doc): the domain name, the GitHub token, the SSH key path, the recovery e-mail — these are the only things that make this guide work without you.

## Updating later

```
cd ~/basestack && git pull && npm ci && npm run build && sudo systemctl restart basestack
```
(If a step fails, check the systemd journal from Part 2B before asking for help: `journalctl -u basestack -n 50`.)

If the update ships database migrations, take the one-command safety net first — `npm run backup:snapshot`, then restart; anything looks wrong? `npm run backup:restore` (both refuse to act on missing preconditions; see INSTALL.md "Upgrading a live install" and issue #66 for the full acceptance cycle).

## Part 2D — variant: running with Docker

BaseStack includes a multi-stage `Dockerfile` (`node:22-bookworm-slim`), `docker-compose.yml`, and a GitHub Actions workflow that publishes images to **`ghcr.io/mwbreur/basestack`** on pushes to `main` and `v*` tags.

```bash
# Build locally and start (mounts ./data and ./uploads)
docker compose up -d --build

# First-time setup: seed demo data and set a real owner password
docker compose exec basestack npm run seed
docker compose exec basestack node scripts/setpassword.mjs eigenaar 'choose-a-real-password'
```

Or pull the prebuilt private image from GHCR (requires `docker login ghcr.io` with a token that has `read:packages`):

```bash
docker compose pull && docker compose up -d
```

- **Persistent volumes:** `./data:/app/data` (SQLite database, WAL files, `.secret`) and `./uploads:/app/uploads` (resized photos). Keep host ownership writable by the container's `node` user (UID `1000`).
- **Sub-path (`BASE_PATH`):** `next.config.ts` bakes `BASE_PATH` during `next build`, so pass it as a build arg too: `BASE_PATH=/yoursite docker compose up -d --build` (or `--build-arg BASE_PATH=/yoursite`).
- **Reverse proxy trust:** `server.mjs` is the container entrypoint, so `BASESTACK_TRUSTED_PROXY` works the same way — set it to the proxy container's stable private IP on the Docker network (see **Client identity for public forms** above).

## Troubleshooting, server edition

| Symptom | Fix |
|---|---|
| `git clone` asks for Username/Password | Username = your GitHub username, Password = the token from Part 0. (Personal access tokens work as passwords for Git HTTPS on GitHub.) |
| SSH says `connection refused` | Wrong IP/port or the host blocked SSH — ask the hosting company. |
| `npm run build` crashes / memory error | Add swap (Part 2B) or build on your own machine and upload the folder. |
| Password doesn't work at `/admin/login` | Re-run `node scripts/setpassword.mjs eigenaar 'new-password'` — it takes effect immediately. |
| Site is down after updates | Normally just run `npm run build` and restart. If a crash happened: check logs, restore from backup, ask mwbreur. |
| App runs behind a sub-path but links/redirects break | `BASE_PATH` and `NEXT_PUBLIC_ORIGIN` must each include the full sub-path (`/yoursite`, not `/`). Then **rebuild** (`npm run build`) — the built app prefixes everything with these at runtime. |
| `better-sqlite3` fails with "Could not locate the bindings file" / native addon error | Check that Node.js 22 or newer is installed. better-sqlite3 13.2.0 requires Node.js >=22 and provides platform-specific native binaries; if no prebuilt matches your OS/CPU/libc/Node ABI, rebuild from source with a C++ toolchain (Visual Studio + MSBuild on Windows, build-essential + python3 on Linux): `npm rebuild better-sqlite3`. |
| Something in the guide is wrong or unclear | That's mine to fix — report it (mwbreur), issues get closed within a day. |
| Under server resource limits | A **4 GB RAM/VPS** comfortable; the minimum line is 1 CPU / 1 GB / 20 GB disk. Never share the server with other sites. |

## Workshop appointments

The first app start adds nullable columns and a time index to the existing SQLite database. Back up the database before upgrading. No records need rewriting. Legacy timed requests reserve 60 minutes. Date-only requests remain visible for manual follow-up and do not claim a specific slot.

Use /admin/uren for weekly hours (one range such as 09:00-17:30 per day, unrecognised values close that day). Use /admin/afspraken for dated overrides, service duration, cleanup buffer, a required question per service, and shared capacity. Save the blank row to add another service or override. Defaults are one concurrent booking, 60 minutes of notice, a 90-day inclusive horizon, and 60-minute services without a buffer. Existing requests keep their original reserved length. Changes affect new bookings only.

Times use Europe/Amsterdam. Starts are on quarter hours. The service and buffer must fit before closing. Nonexistent or repeated clock times and intervals crossing a clock change are unavailable. Requests hold capacity immediately. Cancellation releases it permanently. Make a new booking to restore a cancelled slot.

### Optional email provider

No mail is sent by default. To enable it, run a single scheduled worker every five minutes from the app root with the following environment supplied by the scheduler (the script does not read .env.local).

- APPOINTMENT_MAIL_URL sets the HTTPS endpoint of your email delivery adapter.
- APPOINTMENT_MAIL_TOKEN optionally supplies a bearer token.
- APPOINTMENT_REMINDER_HOURS sets the reminder window (24 by default, 0 disables reminders).

Run `flock -n data/appointment-mail.lock node scripts/appointment-mail.mjs`. The provider receives a JSON POST with event (confirmation or reminder), to, service, time (local YYYY-MM-DDTHH:mm), and timeZone. It must deduplicate on the Idempotency-Key header and return 2xx on acceptance. Failures are retried on the next run. Only future confirmed bookings with a service receive mail. Confirmation inside the reminder window replaces the reminder. Test with a staging adapter before enabling production delivery.

## Invoice snapshots

Back up the SQLite database before upgrading. Invoices with an issued_snapshot are imported once into invoice_documents, including when a previous release already created the ledger. The importer keeps the original lines, amounts and displayed number. Missing seller fields use available settings at migration time. Previous logos and changes to other unsaved details cannot be recovered. An unreadable snapshot or conflicting issued numbers stop migration for manual review. Never discard historical data to bypass a conflict.

Older invoices without a record of issuance remain drafts. Verify these against any copies already sent. The initial ledger migration archives their metadata and reserves their numbers in invoice_legacy.

Save a draft and review its concept printout. The separate issue action posts the saved version, including job lines, seller details and logo. A changed draft or job requires review before posting. Enter a unique invoice number or leave it empty for automatic numbering. Numbers are compared in normalized uppercase across invoices and credit notes.

Prices exclude VAT. The application sums integer cents, then rounds VAT once on the subtotal to the nearest cent, with halves rounded up. Corrections reverse the exact saved amounts. Use a full credit and a new service job for a replacement invoice. Both documents remain printable. A job with an issued invoice cannot be deleted.

Keep invoice_documents and invoice_legacy with the rest of the database when restoring backups.

## Runtime dependency notes

**@js-temporal/polyfill is a deliberate, audited dependency (issue #74, 2026-12-25).** Call sites:
`app/admin/(app)/afspraken/Planner.tsx` (day navigation in the planner UI) and `lib/slots.mjs`
(every slot/date computation on the booking path). The supported Node LTS lines (v22 per
DEPLOY.md 1.1) ship no native `Temporal` — verified on v22.22.1: `globalThis.Temporal === undefined`
— so the polyfill is load-bearing, not dead weight. It stays until a supported runtime/browser
target demonstrates native Temporal; re-audit when Node marks it stable. To catch future dead
weight: `node scripts/check-deps-usage.mjs` (runs weekly via `.github/workflows/deps-audit.yml`).
