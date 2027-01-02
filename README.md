<p align="center">
  <img src="./docs/assets/banner.svg" alt="BaseStack — self-hosted motorcycle dealership and workshop suite (designed banner graphic, not a screenshot)" width="100%" />
</p>

<h1 align="center">BaseStack</h1>

<p align="center">
  <strong>Self-hosted motorcycle dealership &amp; workshop suite — public storefront, admin back office, scheduling, and immutable Dutch-compliant invoicing in one process and one SQLite file.</strong>
</p>

<p align="center">
  <img alt="Release" src="https://img.shields.io/badge/release-v0.0.16-8b5cf6?style=for-the-badge" />
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16%20App%20Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-better--sqlite3%20WAL-003b57?style=for-the-badge&logo=sqlite&logoColor=white" />
  <img alt="Tailwind CSS v4" src="https://img.shields.io/badge/Tailwind-v4-06b6d4?style=for-the-badge&logo=tailwindcss&logoColor=white" />
  <img alt="WebAuthn" src="https://img.shields.io/badge/Auth-Passkeys%20%2B%20HS256-16a34a?style=for-the-badge" />
  <img alt="Regression Tests" src="https://img.shields.io/badge/regressions-57%20suites-22c55e?style=for-the-badge" />
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-fbbf24?style=for-the-badge" /></a>
</p>

<p align="center">
  <a href="#-quickstart">Quickstart</a> ·
  <a href="#-features">Features</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-invoicing--nl-compliance">Invoicing</a> ·
  <a href="#-security">Security</a> ·
  <a href="#-roadmap">Roadmap</a> ·
  <a href="./CHANGELOG.md">Changelog</a> ·
  <a href="./INSTALL.md">INSTALL.md</a> ·
  <a href="./DEPLOY.md">DEPLOY.md</a>
</p>

---

> **Built for owners, not ops teams.** Everything runs inside a single Node.js process backed by SQLite — no managed databases, no external SaaS lock-in, and no rebuild required when business details, branding, or theme colors change.
>
> **First deployment:** MotoSchurink (`In- en verkoop van motorfietsen`).

<!-- Screenshot slots (issue #129): real storefront/admin captures with seeded demo
     data belong here — one hero shot plus a collapsed gallery. Capture steps and the
     reserved filenames live in docs/assets/README.md. Do not embed mock-ups. -->

---

## ✨ Features

### Public Storefront
- **Dynamic home page** — responsive hero banner, enlarged scrolling showcase marquee, live open/closed status (Sunday-first schedule aware), news highlights, and clear contact CTAs.
- **Inventory & photo lightbox** (`/motoren`, `/motoren/[slug]`) — searchable catalogue with in-page photo lightbox and keyboard/arrow navigation.
- **Trade-in intake** (`/inkoop`) — multi-photo trade-in form with server-action body limits (up to `50mb` middleware cap) and aggregate upload validation.
- **Workshop maintenance & contact** (`/onderhoud`, `/contact`, `/over`) — protected by a shared abuse-control layer (honeypot, duplicate fingerprints, per-client rate limits, and form-wide circuit breakers).
- **Legal pages** (`/privacy`, `/voorwaarden`) — editable directly from the admin panel.
- **Admin-gated content** — news highlights and the five homepage block sections (gallery, testimonials, FAQ, about, services) are managed from the back office; the Admin → Modules toggles hide them instantly, no restart needed (#118).

### Admin Back Office (`/admin`)
| Module | Route | What you can manage |
|---|---|---|
| **Dashboard** | `/admin` | At-a-glance operational overview |
| **Inventory** | `/admin/bikes` | Full CRUD, photo uploads via `sharp`, pricing, status, private purchase price / costs / potential profit (unified editor), plus admin-only `frame_number` and `kenteken` fields |
| **Trade-in Inbox** | `/admin/inkoop` | Review incoming trade-in requests, approve/reject, update stock |
| **Customers & CRM** | `/admin/crm`, `/admin/customers` | Lead follow-ups and customer records — the sales cycle from enquiry to sold bike (#117) |
| **Workshop Motorcycles** | `/admin/workshop` | Workshop-focused motorcycle view tied to work orders and customers (#117) |
| **Parts Catalogue** | `/admin/parts` | Stock items, catalogue links on cost lines, pending supplier orders with local receipt tracking (#116) |
| **Appointments** | `/admin/afspraken` | Configurable service types, durations, buffers, capacity checks, DST-safe `Europe/Amsterdam` quarter-hour slots, cancellation capacity release, optional reminder emails |
| **Service & Invoices** | `/admin/service` | Work orders, parts/labor lines, concept review, immutable invoice issuance, e-mail the factuur (SMTP or mailto fallback), and full credit notes |
| **Invoices** | `/admin/invoices` | Search, print, and mail-resend every issued invoice and credit note — guarded by the `invoices` area, so sales roles get a complete invoice workflow without workshop access |
| **News** | `/admin/nieuws` | Publish updates with resized image uploads |
| **Homepage Blocks** | `/admin/blokken` | Gallery, testimonials, FAQ, about & services sections — each hideable via Admin → Modules (#118) |
| **Newsletter** | `/admin/nieuwsbrief` | Newsletter recipients and sends |
| **Opening Hours** | `/admin/uren` | Weekly schedule driving live open/closed indicators |
| **Terms** | `/admin/voorwaarden` | Edit public terms & conditions without redeploying |
| **Settings** | `/admin/settings` | Contact info, KvK/BTW, IBAN, social links, logo/favicon/banner uploads, 4 runtime CSS color variables (`volt`, `ink`, `panel`, `edge`), the Modules card (Inkoop / Nieuws / Blokken / Aankondiging toggles) and the storefront customizer — its *reset to defaults* also clears the browser-local theme preset (#118) |
| **Passkeys & password** | `/admin/passkeys` | WebAuthn passkey enrollment and management, plus in-admin password change (current password required; other sessions are signed out) |

### Everyday Use Cases
| Situation | Flow |
|---|---|
| Customer calls: *"My bike needs service"* | **Admin → Service**: create work order, add lines, review concept, issue frozen invoice, print |
| New bike arrives / price changes | **Admin → Bikes**: update stock and photos; public catalogue reflects changes immediately |
| Trade-in submission arrives | **Admin → Inkoop**: inspect uploaded photos, approve or decline, track notes |
| Company details, KvK, BTW, or colors change | **Admin → Settings**: updates nav, footer, contact, and future invoices live — zero rebuild |
| Hardened owner login | **Admin → Passkeys**: combine password lockout protection with WebAuthn passkeys |

---

## 🚀 Quickstart

> **Never installed Node before?** Follow **[INSTALL.md](./INSTALL.md)** for a beginner-friendly walkthrough from an empty terminal to a running site.
>
> **Deploying to a server or sub-path (`BASE_PATH`)?** See **[DEPLOY.md](./DEPLOY.md)** for hosted, VPS, reverse-proxy, and `BASESTACK_TRUSTED_PROXY` setup.

```bash
npm ci               # Node v22/v24/v26 LTS; better-sqlite3 requires Node >=22
npm run seed         # Idempotent demo data: owner account + 5 motorcycles
node scripts/setpassword.mjs eigenaar 'choose-a-unique-password' # Set your owner password
npm run dev          # Local dev server → http://localhost:3000
```

For production:

```bash
npm run build        # Production Next.js build
npm start            # Runs custom server.mjs (reads BASE_PATH & BASESTACK_TRUSTED_PROXY)
```

**Initial owner login:** username `eigenaar`; set your own password immediately after seeding with `scripts/setpassword.mjs`. No reusable default password is created.

**Docker:**

```bash
docker compose up -d --build
docker compose exec basestack npm run seed
docker compose exec basestack node scripts/setpassword.mjs eigenaar 'choose-a-unique-password'
```

Prebuilt images publish to **`ghcr.io/mwbreur/basestack`** on `main` and `v*` tags (see [DEPLOY.md — Docker](./DEPLOY.md#part-2d--variant-running-with-docker)).

> [!TIP]
> Running behind Nginx/Caddy/Traefik on a sub-path like `/shop`? Set `BASE_PATH=/shop`. BaseStack handles basePath-aware redirects and even self-heals doubled prefix requests (`307`).

---

## 🏗️ Architecture

```mermaid
flowchart LR
    Visitor["Public Visitor / Admin Browser"] --> Proxy["Reverse Proxy (optional BASE_PATH)"]
    Proxy --> Server["server.mjs + Next.js 16 App Router"]
    Server --> MW["proxy.ts (upload cap, basePath self-heal)"]
    MW --> Public["Public Routes (/, /motoren, /inkoop, /contact)"]
    MW --> Admin["Admin Routes (/admin/* + requireAdmin)"]
    Public --> Abuse["lib/abuse.ts (HMAC per-client + circuit breaker)"]
    Admin --> Auth["jose HS256 Cookies + WebAuthn Passkeys"]
    Admin --> Ledger["lib/invoice-ledger.mjs (immutable snapshots + credits)"]
    Public --> DB[("SQLite WAL\ndata/motoschurink.db")]
    Admin --> DB
    Abuse --> DB
    Auth --> DB
    Ledger --> DB
    Server --> Media["sharp → uploads/ → /api/media/*"]
```

| Layer | Technology |
|---|---|
| Framework | **Next.js 16** (App Router, Server Components, Server Actions) + **React 19** + **TypeScript 5.9** |
| Database | **SQLite** via `better-sqlite3` (WAL mode) — single file at `data/motoschurink.db` |
| Styling | **Tailwind CSS v4** — mobile-first dark theme with runtime CSS custom properties |
| Media | **sharp** (validated MIME type + dimensions, resized into `uploads/`, served via `/api/media/...`) |
| Auth | Stateless **HS256** cookies (`jose`, `HttpOnly`, `SameSite=Lax`) + **WebAuthn** (`@simplewebauthn/server`) |
| Server | Custom **`server.mjs`** enforcing trusted-proxy socket peer checks (`lib/client-address.mjs`) |

---

## 🧾 Invoicing & .nl Compliance

- **Drafts track the work order** — save changes and review the concept printout before issuing.
- **Issuance freezes an immutable snapshot** — invoice number, customer data, seller details, logo, line items, and integer-cent totals (VAT rounded once on subtotal, halves up) are written into `invoice_documents` and can no longer drift when a job is edited later.
- **Unified ledger & credit notes** — `lib/invoice-ledger.mjs` governs issuance, normalized uppercase unique numbering across invoices and credit notes, and full credit-note reversals. Replacement invoices use a new work order; issued jobs cannot be deleted.
- **E-mail the factuur** — `lib/invoice-mail.ts` sends the posted invoice over the SMTP config from Admin ▸ Nieuwsbrief (shared by the job page and `/admin/invoices`); the recipient is frozen into the immutable snapshot at posting time, with a pre-filled `mailto:` fallback when no address or SMTP is configured.
- **Safe legacy migration** — existing `issued_snapshot` records are imported once into `invoice_documents`, while legacy unissued rows remain drafts and reserve their numbers in `invoice_legacy`.

See **[DEPLOY.md#invoice-snapshots](./DEPLOY.md#invoice-snapshots)** for full backup and upgrade steps.

---

## 🔒 Security

- **Defense-in-depth auth** — every mutating server action calls `requireAdmin()` directly rather than relying solely on layout guards; `/admin/login` redirects authenticated users.
- **Durable login lockout** — each failed password attempt is counted once; lockout state (`failed count`, `locked_until`) persists in SQLite across restarts.
- **Password rotation without shell access** — Admin → Passkeys changes your own password after re-authenticating with the current one (minimum 10 characters); a per-user session version invalidates every other session immediately while this device stays signed in and passkeys keep working. `scripts/setpassword.mjs` remains the forgotten-password recovery path and invalidates sessions the same way.
- **SQLite-backed WebAuthn challenges** — ceremony-keyed, atomic consume-once with expiry (no process-memory `globalThis` Maps).
- **Per-client form quotas + circuit breakers** — `lib/abuse.ts` keys buckets by installation-secret HMAC of the trusted socket peer (`BASESTACK_TRUSTED_PROXY`), preventing spoofing and single-visitor starvation, with a `10×` form-wide ceiling on contact, trade-in, and newsletter forms.
- **Upload & dependency hardening** — MIME/dimension checks via `sharp`, `50mb` middleware body cap, and `package.json` overrides pinning patched `postcss` and `sharp`.
- **Session-cookie transport** — the cookie's `Secure` flag follows `COOKIE_SECURE` or the proxy's `X-Forwarded-Proto`; internet-facing installs must terminate TLS and set `COOKIE_SECURE=true` ([DEPLOY.md](./DEPLOY.md) Part 3).
- **No tracked secrets** — `data/.secret` is generated per environment and excluded from git.
- **Reporting a vulnerability** — please use the private route in [SECURITY.md](./SECURITY.md), not a public issue.

---

## 🧪 Verification & CI

Every push and pull request to `main` runs `.github/workflows/ci.yml`: type-checking, production build, idempotent DB seeding, and all self-isolating live-server regression scripts via `scripts/run-regressions.mjs`.

```bash
npm run typecheck    # tsc --noEmit
npm test             # typecheck + build + full regression suite (scripts/test-*.mjs)
```

<details>
<summary><strong>Regression test suites (57 scripts, auto-discovered by <code>scripts/run-regressions.mjs</code>)</strong></summary>

1. `test-client-address.mjs` — trusted proxy socket peer validation
2. `test-form-throttle.mjs` — per-client HMAC buckets, concurrency, and circuit breakers
3. `test-inkoop-uploads.mjs` — multi-photo trade-in body limits and aggregate caps
4. `test-invoice-ledger.mjs` — unified ledger math, normalized unique numbering, credit reversals
5. `test-invoice-snapshot.mjs` — immutable issuance, legacy import, edit/delete guards
6. `test-invoice-mail.mjs` — invoice e-mail: snapshot-frozen recipient, SMTP send, mailto fallback, template parity
7. `test-login-failures.mjs` — exact single-count failed login and durable lockout
8. `test-passkey-challenges.mjs` — SQLite passkey challenge persistence, expiry, consume-once
9. `test-scheduling.mjs` — capacity checks, DST-safe slots, buffers, cancellation release

…and 48 more (`ls scripts/test-*.mjs`) covering i18n parity, design tokens, storefront themes and the customizer, media routes, migrations, restore round-trips, repo hygiene, and dependency usage.

</details>

---

## 🗺️ Roadmap

The repository is public; the live project hub still lives right here inside GitHub:

- **Project Board** — track shipped work, active PRs, and upcoming epics in the **BaseStack Roadmap** project.
- **Discussions** — release announcements, architecture notes, ideas, and Q&A.
- **Recently shipped tracks** — bilingual NL/EN localization (#40–#43), floating
  WhatsApp contact button (#35, #39), design system / glass header / homepage
  blocks (#24, #36–#38) and multi-workshop configurability (#23, #26–#28, #30)
  all landed in December 2026.
- **Open right now** — real storefront/admin screenshots for this README (#129)
  and enabling private vulnerability reporting (#126). See the
  [open issues](https://github.com/mwbreur/basestack/issues) for the live list.

---

## 📚 Documentation

| Document | Purpose |
|---|---|
| [docs/](./docs/README.md) | Full in-repo docs hub (architecture, invoicing, scheduling, security, deployment, CI) |
| [INSTALL.md](./INSTALL.md) | Step-by-step setup for complete beginners |
| [DEPLOY.md](./DEPLOY.md) | Hosting, VPS, sub-path `BASE_PATH`, trusted proxy, and invoice snapshot migrations |
| [CHANGELOG.md](./CHANGELOG.md) | Version history in Keep a Changelog format |
| [SECURITY.md](./SECURITY.md) | How to report a vulnerability privately |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Setup, tests, and how to open a pull request |
| [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) | Community standards |
| [Releases](https://github.com/mwbreur/basestack/releases) | Tagged builds from `v0.0.1` onward, with release notes |

---

## ❤️ Support

BaseStack is a hobby project and free to use. If it saves you time and you'd
like to chip in towards development time and hosting, you can
[donate via PayPal](https://paypal.me/MichielBreur) — entirely optional, and always appreciated.

💬 **Using BaseStack? I'd love to hear about it.** Say hi, ask a question, share your setup, or suggest an idea in [Discussions](https://github.com/mwbreur/basestack/discussions) — it's a hobby project, and hearing from real users is the best motivation there is.

---
## 📄 License

BaseStack is released under the [MIT License](./LICENSE). You may use, copy, modify and
redistribute it — including running it for your own workshop or dealership — as long as the
copyright and permission notices are kept. The software is provided "as is", without warranty.

---

## 👥 Collaborators

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/mwbreur">
        <img src="https://github.com/mwbreur.png?size=80" width="80" alt="mwbreur" /><br />
        <strong>mwbreur</strong>
      </a><br />
      <sub>Owner · Admin</sub>
    </td>
    <td align="center">
      <a href="https://github.com/Thingsus">
        <img src="https://github.com/Thingsus.png?size=80" width="80" alt="Thingsus" /><br />
        <strong>Thingsus</strong>
      </a><br />
      <sub>Collaborator · Write</sub>
    </td>
  </tr>
</table>

---

<p align="center">
  <strong>BaseStack</strong> — Current release: <a href="https://github.com/mwbreur/basestack/releases/tag/v0.0.16">v0.0.16</a> (plus active hardening on <code>main</code>)
</p>

