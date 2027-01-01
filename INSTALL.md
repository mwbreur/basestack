# Installing BaseStack

BaseStack is a self-hosted motorcycle dealership & workshop suite: a public storefront
plus an admin back office (inventory, appointments, service, invoicing) in one Node.js
process backed by one SQLite file. This page takes you from an empty terminal to a
running site you can sign in to. For hosting it on a server with HTTPS, a reverse proxy
or a sub-path, continue with [DEPLOY.md](./DEPLOY.md) afterwards.

There are two ways to run it. **Docker is the easiest** if you already use Docker;
**Node.js directly** is best if you want to look at or change the code.

## Option A — Docker (recommended for running it)

You need [Docker](https://docs.docker.com/get-docker/) with the Compose plugin.

```bash
git clone https://github.com/mwbreur/basestack.git
cd basestack
docker compose up -d --build
docker compose exec basestack npm run seed
docker compose exec basestack node scripts/setpassword.mjs eigenaar 'choose-a-unique-password'
```

Then open <http://localhost:3000> for the storefront and
<http://localhost:3000/admin/login> for the back office. Sign in as **`eigenaar`** with
the password you just set.

Your data lives in `./data` (the SQLite database and the per-install secret) and
`./uploads` (resized photos) next to `docker-compose.yml` — back those two folders up,
and they survive image rebuilds and upgrades.

## Option B — Node.js directly (recommended for trying or developing)

You need **Node.js 22 or newer** (22/24/26 are tested in CI; `better-sqlite3` requires
Node >= 22) and Git. Check with `node --version`; if Node is missing or too old, install
the current LTS from <https://nodejs.org>.

```bash
git clone https://github.com/mwbreur/basestack.git
cd basestack
npm ci
npm run seed
node scripts/setpassword.mjs eigenaar 'choose-a-unique-password'
npm run dev
```

Open <http://localhost:3000> (storefront) and <http://localhost:3000/admin/login>
(back office, user `eigenaar`, the password you set). `npm run dev` reloads on save and
is for local use; for a production-style run use:

```bash
npm run build
npm start
```

## First sign-in checklist

1. **Set your own password** (the `setpassword` step above). Seeding creates the owner
   account with a random password — there is intentionally **no default password** to
   look up, so skipping that step means you cannot sign in.
2. **Replace the demo data.** Seeding adds 5 demo motorcycles so you can see how the
   storefront looks; delete or edit them in Admin → Bikes, and set your real business
   details (name, contact info, KvK/BTW, IBAN, logo/colors) in Admin → Settings.
3. **Add a passkey** in Admin → Passkeys for a stronger, faster sign-in. You can also change your password there later (current password required; other sessions are signed out).
4. **Before putting it online**, read [DEPLOY.md](./DEPLOY.md): HTTPS, the
   `COOKIE_SECURE` / trusted-proxy settings, and the post-launch checklist matter for an
   admin login on the internet.
5. **Back up** `data/` (and `uploads/`): `npm run backup:snapshot` takes a database
   snapshot; see "Upgrading a live install" below for snapshot/restore.

## Troubleshooting first installs

- **`npm ci` fails building `better-sqlite3`** — your Node version is probably older
  than 22, or a native build tool is missing. Upgrade Node first; on Linux you may also
  need `python3`, `make` and a C++ compiler.
- **"no user 'eigenaar'" from `setpassword`** — run `npm run seed` first; it creates the
  owner account (and is safe to re-run).
- **Port 3000 already in use** — stop the other process, or for Docker set
  `HOST_PORT=3001 docker compose up -d` and open <http://localhost:3001>.
- **Forgot the owner password** — there is no e-mail reset; run the `setpassword`
  command again on the machine/container that holds the database. That also signs
  out every existing session for the account. (If you still know the password,
  change it in Admin → Passkeys instead — no shell needed.)

---

## Upgrading a live install (issue #66 — one documented, reversible step)

The app applies pending schema migrations automatically at boot (`lib/migrate.ts`, versioned via
`PRAGMA user_version`). Before you pull new code on a machine with real data, take a snapshot:

```bash
npm run backup:snapshot   # copies data/motoschurink.db to .backup-<UTC>-before-migration next to it
```

Then update the code and restart the site. If anything looks wrong afterwards — or you simply want
back — **stop the application completely first** (Ctrl+C for a local process, or stop the Docker
container/service), then restore the database:

```bash
npm run backup:restore    # verifies the snapshot, atomically replaces the DB, re-verifies
```

Do not restore while the app is running. An open SQLite connection can continue writing to the old
database inode, and an active WAL can conflict with the restored database. The restore command uses
a same-filesystem rename for the database swap; keep the application stopped until it completes,
then start it again. The snapshot is retained if validation fails.

Both commands refuse to touch anything if their preconditions aren't met (no snapshot → restore
exits 1 without changing files). `npm test` runs the full acceptance cycle end-to-end
(`scripts/test-restore.sh`): fresh install → seed → snapshot → rewind schema → re-apply migrations →
restore, asserting row counts and a live boot after every phase. CI runs it on every push (see
`.github/workflows/ci.yml`). To prove the whole rebuild path — pristine export of main → fresh
checkout → restore of your data dir → zero local artifacts left behind — run
`bash scripts/test-rebuild-atomic.sh`.

