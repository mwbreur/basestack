# Changelog

All notable changes to BaseStack are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning is semantic.
**Release version source of truth:** the git tag (`v*`) + GitHub release are authoritative —
the app is private (deployed via Docker/tarball, no registry), so `package.json`'s version is
not a publishing signal; it is kept in sync with the latest tag at release time. Issue #71.

## [v0.0.3] — 2026-12-25

Changes landed on `main` after [`v0.0.2`](https://github.com/mwbreur/basestack/releases/tag/v0.0.2):

### Added
- **Per-form circuit breaker ceilings** *(1701395, issue #20)* — all three public forms (`contact`, `inkoop`, `nieuwsbrief`) now enforce a generous form-wide ceiling (`10×` the per-client quota) on top of per-client buckets, preventing distributed floods without letting one visitor starve others.
- **Trusted proxy socket peer validation** *(d19d6d3, issue #20)* — added `lib/client-address.mjs`, updated `server.mjs` and `DEPLOY.md` (`BASESTACK_TRUSTED_PROXY`), and added `scripts/test-client-address.mjs` so client IP extraction trusts forwarded headers only from the configured socket peer.
- **Runtime-configurable business configuration** *(issue #23)* — currency, invoice numbering + VAT defaults + payment-terms prefill, configurable job-workflow statuses with per-status transition enforcement (admin UI at `/admin/statuses`), reusable job templates, optional custom fields on vehicle/customer/job records, setup wizard, module toggles (public layout hides disabled-module chrome), and theme presets — all without source edits for a second workshop profile.
- **Admin design system & UX wave** *(issues #24 §1–6, #64–#70)* — primitives consolidated into `lib/ui.ts`; category filter chips on the public inventory list; per-admin table-density preference; admin shell redesigned (grouped sidebar nav, content column widened to a 2560px cap); ten management pages scaled to full column width; AA-contrast button tokens; dialogs migrated to the shared primitives.
- **CRM & sales features** — enquiry pipeline with owner assignment, status transitions and convert-to-job *(issue #28)*; service package CRUD + public visibility *(issue #26)*; vehicle category taxonomy with per-category spec fields *(issue #27)*; staff roles & granular per-action permissions *(issue #30)*; per-admin UI language *(issue #41)*.
- **Bilingual NL/EN localization** *(issues #40, #42, #62, #65)* — three waves: bilingual public site + per-field admin translations; 132 EN placeholder values translated with parity + untranslated-guard scripts (`scripts/test-i18n-parity.mjs`); mobile shell labels; dashboard relative-time strings.
- **Public site & marketing** *(issues #36–#39)* — configurable header + hero presentation; admin-managed homepage content blocks; announcement strip; per-route SEO metadata (OG/Twitter cards, canonical, LocalBusiness JSON-LD, sitemap + robots); floating WhatsApp contact button with number validation *(issue #85)*.

### Changed
- **Unified invoice ledger & fresh schema repair** *(3e03484)* — consolidated issuance and credit-note handling in `lib/invoice-ledger.mjs`, repaired fresh database schema creation, imported pre-existing frozen `issued_snapshot` rows into `invoice_documents`, and updated `README.md`, `DEPLOY.md`, and `scripts/test-invoice-snapshot.mjs`.
- **Next.js 15 → 16 migration** *(issue #60)* — bumped to `next@^16.0.0` (Turbopack is now the default bundler). Process + caveats documented in issue #60: config key `middlewareClientMaxBodySize` → `experimental.proxyClientMaxBodySize`; `middleware.ts` → `proxy.ts` with the exported function renamed to `proxy` (Next 16 enforces the export name); action-id discovery in `scripts/test-form-throttle.mjs` and `scripts/test-passkey-challenges.mjs` re-pointed at Turbopack's chunk layout (`.next/server/chunks/ssr/*_actions_mjs_*.js`) with the webpack-era paths kept as fallback. TypeScript 7.x deliberately NOT adopted yet: it drops the `transpileModule` JS API the test hook relies on — decision + trigger conditions in issue #60.
- **Dependency upgrades** (#49, #51, #52) — better-sqlite3 11.10.0 → 13.2.0 (#49), @types/node 22.20.8 → 26.6.12 (#51), @simplewebauthn/server 13.3.3 → 14.2.1 (#52), @types/better-sqlite3 7.6.13 → 9.6.0 — these four bumps landed on main after the v0.0.2 tag but were never recorded here; per DEPLOY.md, better-sqlite3@13+ restores prebuilt-binary coverage for current Node LTS lines (the old v25/v26 ABI gap was an @11-era issue).
- **TypeScript declaration synced** — package.json + lockfile now declare `typescript@^5.9.3`, the version actually installed and in use; the stale `^5.7.0` range is gone. 7.x remains deliberately excluded (it drops the `transpileModule` JS API the test bootstrap needs — see the migration entry above; re-trial conditions in issue #60). README badge + stack table and docs/architecture.md corrected to match; architecture.md also still claimed Next.js 15 — fixed to 16.
- **Storefront appearance playground** *(issue #91)* — new admin settings section with a live storefront preview (background, depth and motion presets); per-store config resolution with safe numeric coercion, an empty-config-file guard, and per-section error isolation so one invalid field cannot discard the rest; regression suite covering every honoured config key.
- **Security & deployment hardening** — sessions revoked immediately on account deletion (#90); hard-coded demo owner password removed (#89); CI fails on high-severity dependency advisories (#84); Dependabot major-version policy notes (#75); docker runtime image prunes devDependencies and ignores source-map leaks (#87); multi-stage Dockerfile with non-root user; CI matrix verifies against Node 22/24/26 (LTS support script must pass and end green — DEPLOY.md); runtime image bumped to node:26-bookworm-slim by Dependabot (#92).
- **Admin navigation & layout** — sidebar nav grouped by function (Voorraad/Klanten/Workshop/Website/Beheer) with collapsible groups; pagination/filter links keep the basePath prefix (the portal runs under subpaths); stale-chunk self-healing for cache-backed deploys; marketplace/repair-era API paths removed from the frontend.
- **Test suite** — 30 → 32 suites: per-suite isolation so the full run no longer races on a shared SQLite file; six env/URL-dependent scripts (adminlang/enquiries/packages/userdensity/invoice-snapshot/e2e) now run with isolated manifests + DB pools (the last PR that touched these gotoup failed flake-rate checks).

---

## [v0.0.2] — 2026-12-23

Second-wave release focused on hardening, immutable invoicing, workshop scheduling, and automated verification.

### Added
- **Immutable invoice issuance & credit notes** *(PR #32, issue #21)* — issued invoices freeze customer data, seller details, logo, lines, and integer-cent totals; post-issue edits are blocked; full credit-note reversals and unified ledger validation with normalized unique invoice numbering.
- **Workshop scheduling** *(PR #31, issue #29)* — configurable capacity, per-service questions, durations, and buffers; DST-safe quarter-hour slots in `Europe/Amsterdam`; cancellation releases capacity; optional reminder mailer (`scripts/appointment-mail.mjs`).
- **Per-client form rate-limit buckets** *(issue #20)* — quotas keyed by installation-secret HMAC of the client IP so concurrent bursts cannot over-admit or exhaust another visitor's window.
- **Shared public form abuse-control layer** *(PR #16, issue #9)* — honeypot, rate limiting, and duplicate submission fingerprints shared across public forms.
- **SQLite-persisted WebAuthn challenges** *(PR #15, issue #10)* — ceremony-keyed, atomic consume-once passkey challenges with expiry replacing in-memory `globalThis` Maps, plus regression tests.
- **CI workflow & regression runner** *(PR #17, issue #12; PR #19, issue #19)* — `.github/workflows/ci.yml` runs type-checking, production build, idempotent DB seeding, and self-isolating live-server regression tests on every push and PR.
- **In-page photo lightbox** *(PR #18)* — arrow navigation on motorcycle detail pages.
- **Admin-only vehicle identifiers** *(8a7c1d8)* — `frame_number` and `kenteken` fields on bikes in the admin panel.
- **Home page visual polish** *(PR #22)* — responsive hero banner and 20% larger showcase marquee.

### Fixed
- **Failed login double-count** *(PR #13, issue #8)* — each failed password attempt is now counted exactly once toward lockout.
- **Server Action & middleware upload limits** *(PR #14, issue #11; PR #22)* — configured Server Action body limits with aggregate photo caps on the trade-in form and raised middleware client body cap to `50mb`.
- **Doubled `BASE_PATH` self-heal** *(491fd0a)* — requests carrying the mount prefix twice now redirect (`307`) to the clean URL.
- **Open-status schedule indexing** *(2d4b597)* — mapped Sunday-first `getDay()` to Monday-first schedule index.

### Documentation
- **Quickstart & invoice accuracy clarifications** *(PR #25)* — clarified draft vs. issued invoice behavior and updated quickstart guidance.

---

## [v0.0.1] — 2026-12-23

First tagged release of BaseStack: a complete small-business website + admin suite in one
Next.js 15 app (SQLite storage, WebAuthn auth, no external services required).

### Added
- **Public site** — pages, contact form, nieuws feed with photo uploads, voorraad and motoren catalogues.
- **Admin panel** (`/admin`) — CRM (inkoop-inbox, afspraak/appointments per customer case with timestamped notes),
  nieuws management with image upload, service jobs & facturen (.nl-required fields: KvK, BTW, IBAN, payment terms,
  per-factuur overrides), settings for contact/social/branding/colors — all runtime-configurable, no rebuild needed.
- **Auth** — password login with lockout-aware rate limiting, optional WebAuthn/passkey support, stateless HS256
  session cookies (`jose`); seeded owner account via `npm run seed` (`eigenaar` / `demo1234`).
- **Docs** — `INSTALL.md` (complete-beginner walkthrough), `DEPLOY.md` (hosted vs own-server, including sub-path
  deployment via `BASE_PATH`, Part 2C).

### Fixed — issues #2–#6, all closed at this tag
- **Critical:** wrong credentials created a valid admin session. `actionRedirect()` is async but was called
  without `await` at every call site, so error paths fell through to `createSession`. All action files now await
  it; verified empirically (wrong creds → 303 error page, no cookie). *(5fd3e52)*
- **Rate limiting** *(issue #4)* — key is now per-account only; the spoofable client-supplied `x-forwarded-for`
  was dropped. Durable lockout state (failed count, `locked_until`) lives in SQLite and survives restarts; the
  in-memory map is a soft throttle on top. *(5fd3e52)*
- **Defense-in-depth** *(issue #3)* — every mutating server action calls `requireAdmin()` itself (`crm`, `nieuws`);
  the layout-level guard alone was a single point of failure. Authed-user redirect on `/admin/login` *(issue #5)*
  and passkey sub-path fix (`PasskeyButton` now uses `useRouter().push()` instead of raw `location.assign("/admin")`). *(1204bea)*
- **Sub-path deployments** — basePath-aware redirects in middleware/actions, double-basePath fix for JS-enabled
  browsers (mode-aware `lib/actionRedirect.ts`), full source audit — no hardcoded paths remain. *(dad6633, 6b1c5c2, 1819b00)*
- **better-sqlite3 ABI** *(issue #2)* — `DEPLOY.md` troubleshooting row; prebuilt binaries exist for Node v22/v24
  ABIs only; pin Node ≤24 LTS or rebuild from source. *(1ca5c84)*

[Unreleased]: https://github.com/mwbreur/basestack/compare/v0.0.3...main
[v0.0.3]: https://github.com/mwbreur/basestack/compare/v0.0.2...v0.0.3
[v0.0.2]: https://github.com/mwbreur/basestack/compare/v0.0.1...v0.0.2
[v0.0.1]: https://github.com/mwbreur/basestack/releases/tag/v0.0.1
