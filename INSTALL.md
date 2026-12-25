# Installation guide — for people who have never done this before

**What you'll end up with:** BaseStack (the MotoSchurink website + admin) running on your own computer.
**Time needed:** ±10 minutes, one internet connection.
**Rule #1:** copy each command exactly, press Enter, and wait until the prompt comes back before typing the next thing. Every step below tells you what you should see when it worked.

---

## Step 0 — open Terminal

- **Mac:** press `Cmd + Space`, type `terminal`, press Enter. A window with a text prompt appears (usually ends in `$` or `%`).
- **Windows:** press the Start button, type `cmd`, press Enter on "Command Prompt".

Everything after "Step 1" happens inside that window. You type a command, press Enter, and read what it prints. Commands are case-sensitive — type them exactly as shown.

## Step 1 — install Node.js (the engine everything runs on)

1. Check if you already have it: in Terminal type `node --version` and press Enter.
   - If you see `v22.x`, `v24.x` or `v26.x` (supported Node.js LTS lines) → **skip to Step 2**.
   - If you see v20 or lower, or a non-LTS release such as v25/v27 → install a supported LTS release (v22, v24 or v26) from nodejs.org, then continue below.
   - If you see `command not found` or an error → continue below.
2. Open your browser and go to **https://nodejs.org**
3. Click the big green **LTS** button (it says something like "Recommended For Most Users") and download the file.
4. Run the downloaded installer. Accept every default — it installs Node **and** the `npm` command you need.
5. **Close Terminal completely and open it again** (this is not optional — the new commands only work in a fresh window). Then verify: type `node --version` → you must see v22, v24 or v26 LTS, and `npm --version` → you must see a version number.

## Step 2 — get the code onto your computer

The repository is **private** — you need an invitation from the owner (mwbreur) first; ask if you can't see it.

- **Easiest (anyone can do this):** log in at https://github.com/mwbreur/basestack in your browser → click the green **Code** button → **Download ZIP** → then double-click the downloaded file in your Downloads folder to unzip it. You now have a `basestack-main` folder.
- **If you use git:** `git clone https://github.com/mwbreur/basestack.git` (it will ask for your GitHub username and a password — GitHub no longer accepts your account password, so paste a *personal access token* as the password; ask mwbreur how to create one, or use the ZIP instead).

## Step 3 — point Terminal at that folder

In Terminal type `cd ` (that's c-d, then a **space**) and then **drag the `basestack-main` folder from Finder/Explorer onto the Terminal window** — it fills in the path for you. Press Enter. You are now "inside" the project.

*(Alternative, if you like typing: `cd Downloads/basestack-main` on Mac, or `cd Downloads\basestack-main` on Windows — only works if the folder is in your Downloads.)*

## Step 4 — install the app's ingredients (once, ±3–5 minutes)

```
npm ci
```

Terminal downloads a few hundred MB and prints progress bars, ending with something like `added 350 packages`. **Wait until the prompt reappears.** When it does and there is no red `ERROR` text: done.
*(You may see yellow `deprecated` warnings — those are normal notes, not failures. If `better-sqlite3` reports that its native binding cannot be loaded, install the platform build prerequisites documented in DEPLOY.md and run `npm rebuild better-sqlite3`. Node.js 22 or newer is required by the current better-sqlite3 release.)*

## Step 5 — fill the database with demo content (one time)

```
npm run seed
node scripts/setpassword.mjs eigenaar 'choose-a-unique-password'
```

You should see a message that the owner account was created and a reminder to set its password. The seed script creates a random, undisclosed initial password; set your own immediately with the command above. This creates `data/motoschurink.db` with a login and demo motorcycles. Safe to run twice — it will just say everything already exists.

## Step 6 — start the site

**First time / checking it works (recommended):**

```
npm run build && npm start
```

The build takes 2–4 minutes (you'll see webpack/next output; ignore yellow warning boxes about pages being rendered "statically" etc.). When it finishes and says `ready` / shows `http://localhost:3000`, open that URL in your browser.

**To stop the site:** go back to the Terminal window and press `Ctrl + C` (once). Closing the window also stops it.

**Later, when changing code (optional):** `npm run dev` starts a "development" version at the same address with automatic reloads. Stop it with `Ctrl + C`. Don't run both at the same time.

## Step 7 — log in

Open **http://localhost:3000/admin/login** and sign in with username `eigenaar` and the unique password you set in Step 5. The public site is at http://localhost:3000.

---

## Secrets & going live (only relevant when putting this on a real server)

Full server walkthrough — hosting companies, VPS, DNS, SSL, backups: **[DEPLOY.md](./DEPLOY.md)**.
Deep-dive guides (architecture, invoicing, scheduling, security, CI): **[docs/README.md](./docs/README.md)**.

- On first run the app writes a random secret to `data/.secret` and uses it automatically — you don't need to do anything for local use.
- When deploying publicly, create a file named `.env.local` in the project folder with these lines (replace the placeholders):

```
SESSION_SECRET=<paste a long random string>
NEXT_PUBLIC_ORIGIN=https://your-domain.tld
COOKIE_SECURE=true
WEBAUTHN_RP_ID=your-domain.tld        # only if you use passkeys on that domain
```

Generate `SESSION_SECRET` with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

---

## Configuration model — what you can change without touching code

Everything an owner can configure lives in one key/value table (`settings`) inside `data/motoschurink.db` and is edited through the admin back office at `/admin`. Every read happens at render time (lib/db.ts `getSetting()`), so **changes apply on the next page load — no restart, no rebuild** (server actions also bust Next's cache automatically). Clearing a field deletes the override, and the shipped default shows again. The inventory below is exhaustive: anything you don't see here is code-level configuration, not an owner setting.

### Owner-editable settings — all read at render time, so existing records re-render with the new value

| Area (edited at `/admin/settings` unless noted) | Keys | Notes |
|---|---|---|
| Contact & legal identity | `contact_phone`, `contact_whatsapp`, `contact_email`, `address_street`, `address_zip`, `address_city`, `kvk_number`, `btw_id` | flow into footer, contact page and invoice header — but see "existing vs new documents" below |
| Social links | `social_instagram`, `social_facebook`, `social_youtube`, `social_tiktok` | rendered in footer/nav |
| Announcement strip (#38B) | `announcement_enabled` (`true`/`false`), `announcement_text`, `announcement_dest` | dest is sanitized on write; invalid/empty → no link on the strip |
| Header & hero presentation (#36) | `header_style` (solid/transparent/glass), `hero_overlay` (none/subtle/strong), `header_sticky` (`on`/`off`), `header_scroll_solid` (`on`/`off`), `hero_title` (≤140 chars), `hero_subtitle` (≤220), `hero_cta1_label`, `hero_cta2_label` (each ≤60), `hero_cta1_href`, `hero_cta2_href` | values are validated against allow-lists on write; empty CTA href → shipped defaults `/motoren` / `/inkoop`; labels/hrefs sanitized before they reach anchors |
| Branding | `site_name`, `brand_logo` (upload), `brand_favicon` (upload, used only when set) | the banner image is the **file** `uploads/hero.webp`, not a settings key; empty `site_name` restores "MotoSchurink" |
| Theme palette | `theme_volt`, `theme_ink`, `theme_panel`, `theme_edge` | must be `#rrggbb`; invalid/empty falls back to the shipped theme; overrides are injected as CSS variables per request |
| Currency (#23) | `currency_code` | uppercase ISO-4217; empty/invalid falls back to **EUR**; resolved per call in lib/format.ts, so changing it re-renders **all amounts — existing records included** — immediately |
| Opening hours / terms / scheduling (each has its own admin page) | `hours` (JSON), `terms`, `schedule` (JSON) | edited at `/admin/uren`, `/admin/voorwaarden`, `/admin/afspraken`; consumed by lib/hours.ts, lib/terms.ts, lib/scheduling.ts with code-level defaults when unset |

### Internal-with-fallback settings — read by the app but no admin editor

`site_tagline` ("Motorshop & Workshop"), `site_city` ("Enschede"), `site_owner` ("Schurink") and `address_country` ("Nederland") are read through lib/site.ts with shipped defaults, but **no field in the admin UI writes them** — they only change via a direct edit of `data/motoschurink.db`. Treat them as reserved for a future settings screen; don't build workflows around them being editable.

### Scope: existing records vs new documents

- Everything in the tables above is re-read per request, so changing a value retroactively changes how **existing records are displayed** (bikes, contact blocks, hero, footer). Nothing is baked into rows at write time.
- The one exception is invoicing: when an invoice is **issued**, its number, date, total and the full document JSON (line items, seller name/address, KvK, BTW, logo) are frozen into a snapshot in `invoice_documents`. Later changes to contact/branding/terms affect **drafts and newly issued invoices only** — an already-issued invoice keeps exactly what it was issued with (that is what scripts/test-invoice-snapshot.mjs guards). Rule of thumb: set your business details *before* issuing documents, not after.

### Module toggles (issue #23 §4 — wired)

Optional features can be switched off via a `modules_disabled` settings key holding a comma-separated list of module names (`inkoop`, `nieuws`, `blocks`, `announcement`), consumed by `isModuleDisabled()` in lib/modules.ts. The public layout resolves the list per request and hides chrome entries for disabled modules (top nav, footer, mobile tab bar) — routes keep resolving, so disabling a module never breaks bookmarks, existing records or data. Toggling in **Settings → Modules** applies on the next page load; no restart or rebuild needed.


## Upgrading a live install (issue #66 — one documented, reversible step)

The app applies pending schema migrations automatically at boot (`lib/migrate.ts`, versioned via
`PRAGMA user_version`). Before you pull new code on a machine with real data, take a snapshot:

```bash
npm run backup:snapshot   # copies data/motoschurink.db to .backup-<UTC>-before-migration next to it
```

Then update the code and restart the site. If anything looks wrong afterwards — or you simply want
back — one command puts the database exactly where the snapshot found it:

```bash
npm run backup:restore    # verifies the snapshot first, swaps it in, re-verifies; deletes it only after a successful boot-check
```

Both commands refuse to touch anything if their preconditions aren't met (no snapshot → restore
exits 1 without changing files). `npm test` runs the full acceptance cycle end-to-end
(scripts/test-restore.sh): fresh install → seed → snapshot → rewind schema → re-apply migrations →
restore, asserting row counts and a live boot after every phase. CI runs it on every push (see
.github/workflows/ci.yml). To prove the whole rebuild path — pristine export of main → fresh
checkout → restore of your data dir → zero local artifacts left behind — run
`bash scripts/test-rebuild-atomic.sh`.


## Troubleshooting — exact symptom → exact fix

| What you see | What it means / what to do |
|---|---|
| `command not found: node` or `npm` | Node isn't installed (or Terminal was open while you installed it). Close Terminal, reopen, retry. Still broken? Restart the computer. |
| `EADDRINUSE` / "port 3000 is in use" | Another copy of the site is already running. Find that terminal window and press `Ctrl + C`, or run `npm start` on a different port: `npm start -- -p 3001` (then visit http://localhost:3001). |
| `npm ci` fails with network errors | Check your internet/VPN/proxy, then run `npm ci` again. It starts a clean install from the committed lockfile. |
| `npm ERR! code ENOENT` while installing | You're not in the project folder — go back to Step 3. |
| `npm ci` fails with "Could not locate the bindings file" / ABI error for better-sqlite3 | Check that you use Node.js 22 or newer and install the native build prerequisites for your platform, then run `npm rebuild better-sqlite3` (see DEPLOY.md troubleshooting). Do not assume every OS/CPU/libc combination has a prebuilt binary. |
| Login doesn't work | Check username `eigenaar` and the unique password you set in Step 5. If you forgot it, use the `scripts/setpassword.mjs` command below. |
| Forgot the owner password | Run `node scripts/setpassword.mjs eigenaar 'new-password'` to reset it immediately without losing any data. (If you want a completely fresh demo database instead: stop the site, delete `data/motoschurink.db*`, and run `npm run seed` again.) |
| Want to verify everything works after changing code | Run `npm test` (type-checks, builds, and runs the full regression suite under `scripts/`). |
| The site won't start after editing code | Run `npm run build` again — Next.js caches builds. If something is weird, delete the `.next` folder and build once more. |
| Make-up / anything else you see that isn't in this table | Write down the full error text, ask mwbreur (or paste it into ChatGPT) — don't guess and don't run random Fix-It commands from blogs. |

## Uninstalling

Stop the site (`Ctrl + C`), delete the `basestack-main` folder. That's it — nothing else was installed on your computer.