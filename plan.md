# BaseStack — Project Plan & Guidelines

> The north star for this project: vision, working rules, collaboration model, and the testing
> standard every change must meet. External contributors start with [`CONTRIBUTING.md`](./CONTRIBUTING.md);
> this document is the deeper operating manual for the maintainer and every agent session working
> on the codebase.

---

## 1. Vision

**BaseStack is a self-hosted motorcycle dealership & workshop suite** — public storefront, admin
back office, scheduling (workshop appointment book), and immutable Dutch-compliant invoicing —
running in **one Node.js process backed by one SQLite file**.

Three commitments that decide every design choice:

1. **Built for owners, not ops teams.** No managed databases, no external SaaS lock-in, no rebuild
   required when business details, branding, or theme colors change. A non-technical owner runs the
   whole business from a browser on their own hardware.
2. **One process, one file.** Next.js 16 (App Router) + `server.mjs` + better-sqlite3 (WAL). If it
   cannot run on a single small VPS or a home server with a Docker container, the feature is wrong.
3. **Dutch compliance is a feature, not a chore.** Invoices are immutable and ledged
   (`lib/invoice-ledger.mjs`, `test-invoice-ledger.mjs`); NL invoicing rules live in
   [`docs/invoicing-and-nl-compliance.md`](./docs/invoicing-and-nl-compliance.md).

First deployment: **MotoSchurink** (in- and sale of motorfietsen). The product is generic enough for
any single-trade dealership; MotoSchurink is the reference installation, never a hardcoded special case.

---

## 2. Architecture at a glance

| Layer | Where | Notes |
|---|---|---|
| Server / routing | `server.mjs`, `app/` | Single process; serves `/unsloth/basestack` subpath in prod (`BASE_PATH`) |
| Data | `lib/db.ts`, SQLite WAL | Schema init + migrations in `lib/migrate.ts`; `data/*.db` never in Git |
| Auth | `lib/auth.ts` | Passkeys (WebAuthn) + HS256 session JWT (`ms_session`, secret from `data/.secret`) |
| Admin UI | `app/admin/(app)/` | Server components + server actions; collapsible settings cards with persisted disclosure |
| Storefront | `app/(public)` routes, `components/StorefrontWizard.tsx` | Theme presets, customizer wizard, marquee/grid playground |
| Domain logic | `lib/*.ts` | invoices, scheduling, modules, permissions, themes, i18n dictionaries |
| Styling | Tailwind v4 + design tokens | **Never a literal color/spacing** — tokens come from `lib/ui` and CSS custom properties (`--color-*`) |
| Docs | `docs/`, README, CHANGELOG | One doc per concern (architecture, security, deployment, design system…) |

---

## 3. Collaboration model

### Who works on this
- **Owner/Maintainer** (`@mwbreur`): reports issues in plain language (often Dutch), approves design
  direction, deploys to production. Design decisions belong to the owner — when an owner override
  contradicts a prior design decision, the owner wins and the decision is recorded as changed.
- **Agent sessions** (AI assistants): implement, test, prove, commit, push. An agent session owns a
  task end-to-end: recon → plan (todo ledger) → code → gates → live proof → commit → push → CI green
  → memory note.

### How we work together
1. **Owner reports are root-cause tickets.** "The picker doesn't work" means: find the actual defect,
   fix the cause, prove it — not patch the symptom. Suppressing an error or special-casing input to
   make a symptom disappear is never a fix.
2. **Every finding gets memory.** Decisions (`decision:`), bugs (`bug:`), invariants (`invariant:`),
   operational knowledge (`ops:`) are written down so the next session doesn't relearn them. A fix
   nobody can recall is a fix that will be made twice.
3. **Small, logical commits.** One concern per commit, message explains *why* (lesson in parentheses
   when a bug taught something). Feature work and test hygiene may ride separate commits; releases
   squash-merge related work.
4. **Branch + PR for external contributors** (see CONTRIBUTING.md). The maintainer and trusted agent
   sessions push directly to `main` on the `github` remote; CI must be green immediately after — a red
   `main` is fixed within the same working session, never left overnight (see §8 incident log).

---

## 4. Golden rules

1. **`main` is always deployable.** Never leave it red. If CI goes red, fix forward in the same session.
2. **No secrets or local data in Git** — `.env.local`, `data/.secret`, `data/*.db`, `uploads/`. CI's
   safety check and `test-repo-hygiene.mjs` enforce this; never fight them.
3. **Server actions never throw on user input.** Validate, then redirect back with `?error=<message>`;
   pages render an inline `<Alert tone="error">`. A thrown error replaces the whole page with Next's
   crash screen ("This page couldn't load") — that is a bug report, not UX (lesson: `b153463`).
   Failed writes must not carry `saved=1` (`lib/actionRedirect.ts` opt-out).
4. **Design tokens only.** Colors, radii, spacing come from `lib/ui` helpers and CSS variables —
   guarded by `test-design-tokens.mjs`. A literal hex in a component is a regression.
5. **All user-facing strings go through i18n.** Admin: `t(lang, key)` with `.replace("{token}", …)`
   for parameters; public: `t(lang, key, vars)`. Every `{token}` must be consumed at its call site —
   `test-dict-placeholders.mjs` fails the build otherwise (lesson: leaked `{n}` on /admin/templates).
6. **NL and EN dictionaries stay in parity.** Both languages get every key; `test-i18n-parity.mjs`
   guards it.
7. **Cache discipline for static assets.** Any edited CSS/JS asset bumps its `?v=` query everywhere it
   appears (tag + service worker), or owners keep seeing stale bytes.
8. **Production mode means rebuild.** The deployed `server.mjs` runs `dev:false`; source edits require
   `npm run build` + restart before any live claim is honest.

---

## 5. Testing guidelines

The suite is the project's immune system: **50 regression scripts**, auto-discovered by
`scripts/run-regressions.mjs`. One command runs the whole gate:

```bash
npm test   # typecheck → production build → 50 regression scripts → restore test
```

### 5.1 The gate ladder (run in order, all must pass)
1. `npm run typecheck` — `tsc --noEmit`, zero errors.
2. `npm run build` — production bundle builds; this is also the artifact you will prove against.
3. `node scripts/run-regressions.mjs` — all `scripts/test-*.mjs`, one shared disposable server + DB.
4. `bash scripts/test-restore.sh` — backup/snapshot/restore round-trip leaves data intact.

CI mirrors this on **node 22, 24, and 26** (`.github/workflows/ci.yml`) plus a Docker build
(`docker.yml`) and dependency audits (`deps-audit.yml`). A change is only done when **all three
matrix legs are green**, not just the local node version.

### 5.2 Red/green protocol for every bug fix
Before fixing, write (or reuse) a regression script that **fails against the old build** and capture
that red output. After the fix, the same script must pass. A fix without a proven-red seed is not
verified — it is a hypothesis.

### 5.3 Hard rules for writing regression scripts (each earned the hard way)
- **Never read `/tmp` staging files or any machine-local state.** Parse the live source of truth
  instead (e.g. `scripts/admin-dicts.mjs` extracts NL/EN dictionaries from `lib/admin-i18n.ts`). CI
  dies ENOENT otherwise (lesson: `000a77e`).
- **If a script imports `.ts` lib modules, ALWAYS re-exec under `scripts/ts-register.mjs`** with
  `if (!process.env.BS_TS_REGISTERED)` — unconditional. Never gate on `process.features.typescript`:
  native ESM never guesses extensions for extensionless relative specifiers inside `.ts` files, and CI
  legs flip that flag independently (bitten twice: `000a77e`, then `81cce4b`).
- **Self-spawning scripts must isolate their DB.** The runner exports `BASESTACK_DB_FILE` and `BASE`
  to every child; a "disposable" test must `delete env.BASESTACK_DB_FILE` (lib/db.ts then defaults to
  `<cwd>/data` inside its own temp dir) or it silently shares state with other scripts.
- **Measure deltas against a forced-zero baseline, then restore.** If a script mutates shared state
  (e.g. login strike counters), zero it first, assert deltas from zero, and restore the pre-test state
  so runs are trace-less regardless of ordering (`test-login-failures.mjs`).
- **Pick the right `$ACTION_ID`.** Pages often contain several `<form>`s (shell logout form shadows the
  first match); select by identifying field names inside each form.
- **Assert effects, not intentions.** POST and observe status/redirect/body/DB — never assume a server
  action ran because the code looks right (an undispatched action returned an identical 303 once).
- **Print one clear `PASS:`/`FAIL:` line per assertion group** with the observed numbers; greppable
  output is how failures get diagnosed from CI logs.

### 5.4 Live proof on `:3001`
After gates pass, prove against a real production build:
1. `npm run build`, kill the old server, restart with `PORT=3001 BASESTACK_TRUSTED_PROXY=127.0.0.1`.
2. Mint an owner session JWT (HS256 over `data/.secret`, claims like `createSession`) and exercise the
   real routes — or assert compiled evidence in `.next/server/chunks` when DOM access is impractical.
3. Keep proof scripts in `/tmp` (ephemeral); anything permanent becomes a regression script instead.
4. A change is not done when it compiles — it is done when **the thing that changed was run and its
   result was looked at**.

### 5.5 What each area is guarded by
| Area | Guard(s) |
|---|---|
| i18n NL/EN parity, placeholder leaks | `test-i18n-parity`, `test-dict-placeholders`, `admin-dicts.mjs` |
| Design tokens / presentation | `test-design-tokens`, `test-header-presentation` |
| Storefront themes, wizard, customizer | `test-storefront-themes`, `test-storefront-customizer`, CSS block assertions |
| Invoicing + NL compliance | `test-invoice-ledger`, `test-invoice-snapshot`, `test-invoice-defaults`, `test-invoice-mail` (SMTP send, snapshot-frozen recipient, mailto fallback) |
| Auth & abuse control | `test-passkey-challenges`, `test-login-failures`, `test-form-throttle` |
| Data integrity | `test-restore.sh`, `backup-restore.mjs`, `test-migration`, `test-rebuild-atomic` |
| Media & uploads | `test-media-route` (public 200+immutable, private 401, traversal 404) |
| Repo hygiene / deps | `test-repo-hygiene`, `check-deps-usage`, `check-unused-deps`, CI safety check |
| Error handling UX | `test-job-fields-errors` (the ?error= banner pattern) |

When adding a feature, add its regression script in the same commit — the runner auto-globs
`scripts/test-*.mjs`, so no wiring is needed. Update the README badge count and CHANGELOG when the
suite size or release changes.

---

## 6. Shipping & release process

1. Work on a todo ledger; finish every item or cancel it explicitly — no silent drops.
2. Gates: `npm test` green **and** live proof ALL GOOD (§5.4).
3. Commit (logical, why-first messages) → push to `github/main` → verify `git rev-parse main github/main` match.
4. Watch CI until **all legs completed/success**; fix forward on any red before ending the session.
5. Releases: bump version (CHANGELOG + badge), squash-merge related PRs, tag; deploy per
   [`DEPLOY.md`](./DEPLOY.md). Remember: fixes on `main` are invisible to users until a portal deploy.

---

## 7. Current state pointers

- Version & history: [`CHANGELOG.md`](./CHANGELOG.md) (latest release line lives there, not here).
- Deployment incl. subpath/trusted-proxy gotchas: [`DEPLOY.md`](./DEPLOY.md), `docs/deployment-and-subpath.md`.
- Design system & theming: `docs/design-system.md`, `docs/custom-theme-guide.md`; the five
  one-click storefront identities (palette + layout bundle, WCAG-checked) live in `lib/storefront-themes.ts`.
- Security model: `docs/security-and-abuse-controls.md`.

## 8. Incident log (why these rules exist)

| When | What happened | Rule born |
|---|---|---|
| CI red on every push | Regression scripts read `/tmp` staging files; timeline test skipped ts-register hook | §5.3 bullets 1–2 (`000a77e`) |
| `{n} diensten + checklist` leaked to owners | Dictionary placeholder never interpolated at call site | Golden rule 5, `test-dict-placeholders` (`3c7af95`) |
| "This page couldn't load" on /admin/job-fields | Server action threw → Next crash screen | Golden rule 3 (`b153463`) |
| Suite red twice inside runner | Shared DB strikes polluted login baseline; `BASESTACK_DB_FILE` inheritance broke isolation | §5.3 bullets 3–4 (`4bc881a`, `c8b6dc7`) |
| CI red again on customizer test | Same ts-hook-skip shortcut re-typed into a new script | §5.3 bullet 2, remembered loudly (`81cce4b`) |
| Theme picker dead | Body-level inline vars shadowed html-level preset vars | Cascade lesson `65812` — styling fixes must verify the winning cascade layer |

---

*This plan is a living document: when a rule proves wrong or a new lesson lands, update this file in
the same commit that applies it.*