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
   - If you see `v20.x`, `v22.x` or `v24.x` (even-numbered = LTS) → **skip to Step 2**.
   - If you see v25/v26 or higher → **stop here**: better-sqlite3 has no prebuilt downloads for those yet. Install Node v22/v24 from nodejs.org instead, then continue below.
   - If you see `command not found` or an error → continue below.
2. Open your browser and go to **https://nodejs.org**
3. Click the big green **LTS** button (it says something like "Recommended For Most Users") and download the file.
4. Run the downloaded installer. Accept every default — it installs Node **and** the `npm` command you need.
5. **Close Terminal completely and open it again** (this is not optional — the new commands only work in a fresh window). Then verify: type `node --version` → you must see v20–v24 LTS, and `npm --version` → you must see a version number.

## Step 2 — get the code onto your computer

The repository is **private** — you need an invitation from the owner (mwbreur) first; ask if you can't see it.

- **Easiest (anyone can do this):** log in at https://github.com/mwbreur/basestack in your browser → click the green **Code** button → **Download ZIP** → then double-click the downloaded file in your Downloads folder to unzip it. You now have a `basestack-main` folder.
- **If you use git:** `git clone https://github.com/mwbreur/basestack.git` (it will ask for your GitHub username and a password — GitHub no longer accepts your account password, so paste a *personal access token* as the password; ask mwbreur how to create one, or use the ZIP instead).

## Step 3 — point Terminal at that folder

In Terminal type `cd ` (that's c-d, then a **space**) and then **drag the `basestack-main` folder from Finder/Explorer onto the Terminal window** — it fills in the path for you. Press Enter. You are now "inside" the project.

*(Alternative, if you like typing: `cd Downloads/basestack-main` on Mac, or `cd Downloads\basestack-main` on Windows — only works if the folder is in your Downloads.)*

## Step 4 — install the app's ingredients (once, ±3–5 minutes)

```
npm install
```

Terminal downloads a few hundred MB and prints progress bars, ending with something like `added 350 packages`. **Wait until the prompt reappears.** When it does and there is no red `ERROR` text: done.
*(You may see yellow `deprecated` warnings — those are normal notes, not failures. If instead you see `Could not locate the bindings file` for better-sqlite3: your Node is too new for the prebuilt downloads — install Node v22 or v24 LTS and run this step again.)*

## Step 5 — fill the database with demo content (one time)

```
npm run seed
```

You should see a line like `created user eigenaar / demo1234`. This creates a local file `data/motoschurink.db` with a login and a handful of demo moto's. Safe to run twice — it will just say everything already exists.

## Step 6 — start the site

**First time / checking it works (recommended):**

```
npm run build && npm start
```

The build takes 2–4 minutes (you'll see webpack/next output; ignore yellow warning boxes about pages being rendered "statically" etc.). When it finishes and says `ready` / shows `http://localhost:3000`, open that URL in your browser.

**To stop the site:** go back to the Terminal window and press `Ctrl + C` (once). Closing the window also stops it.

**Later, when changing code (optional):** `npm run dev` starts a "development" version at the same address with automatic reloads. Stop it with `Ctrl + C`. Don't run both at the same time.

## Step 7 — log in

Open **http://localhost:3000/admin/login** and sign in with username `eigenaar` and password `demo1234` (after Step 5). The public site is at http://localhost:3000.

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

## Troubleshooting — exact symptom → exact fix

| What you see | What it means / what to do |
|---|---|
| `command not found: node` or `npm` | Node isn't installed (or Terminal was open while you installed it). Close Terminal, reopen, retry. Still broken? Restart the computer. |
| `EADDRINUSE` / "port 3000 is in use" | Another copy of the site is already running. Find that terminal window and press `Ctrl + C`, or run `npm start` on a different port: `npm start -- -p 3001` (then visit http://localhost:3001). |
| `npm install` fails with network errors | Check your internet/VPN/proxy, then run `npm install` again. It picks up where it left off. |
| `npm ERR! code ENOENT` while installing | You're not in the project folder — go back to Step 3. |
| `npm install` fails with "Could not locate the bindings file" / ABI error for better-sqlite3 | Your Node is newer than the prebuilt binaries (v25/v26 have none yet). Install Node v22 or v24 LTS, or run `npm rebuild better-sqlite3` (needs build tools; see DEPLOY.md troubleshooting). |
| Login doesn't work | Typo check: username is `eigenaar` (all lowercase), password is `demo1234`. Passwords are case-sensitive. If you never ran Step 5, run it now. |
| Forgot the owner password | Run `node scripts/setpassword.mjs eigenaar 'new-password'` to reset it immediately without losing any data. (If you want a completely fresh demo database instead: stop the site, delete `data/motoschurink.db*`, and run `npm run seed` again.) |
| Want to verify everything works after changing code | Run `npm test` (type-checks, builds, and runs all 8 live-server regression scripts). |
| The site won't start after editing code | Run `npm run build` again — Next.js caches builds. If something is weird, delete the `.next` folder and build once more. |
| Make-up / anything else you see that isn't in this table | Write down the full error text, ask mwbreur (or paste it into ChatGPT) — don't guess and don't run random Fix-It commands from blogs. |

## Uninstalling

Stop the site (`Ctrl + C`), delete the `basestack-main` folder. That's it — nothing else was installed on your computer.