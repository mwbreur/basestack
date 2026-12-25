# Changelog

All notable changes to BaseStack are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning is semantic.
**Release version source of truth:** the git tag (`v*`) + GitHub release are authoritative —
the app is private (deployed via Docker/tarball, no registry), so `package.json`'s version is
not a publishing signal; it is kept in sync with the latest tag at release time. Issue #71.

## [Unreleased]

Changes landed on `main` after [`v0.0.2`](https://github.com/mwbreur/basestack/releases/tag/v0.0.2):

### Added
- **Per-form circuit breaker ceilings** *(1701395, issue #20)* — all three public forms (`contact`, `inkoop`, `nieuwsbrief`) now enforce a generous form-wide ceiling (`10×` the per-client quota) on top of per-client buckets, preventing distributed floods without letting one visitor starve others.
- **Trusted proxy socket peer validation** *(d19d6d3, issue #20)* — added `lib/client-address.mjs`, updated `server.mjs` and `DEPLOY.md` (`BASESTACK_TRUSTED_PROXY`), and added `scripts/test-client-address.mjs` so client IP extraction trusts forwarded headers only from the configured socket peer.

### Changed
- **Unified invoice ledger & fresh schema repair** *(3e03484)* — consolidated issuance and credit-note handling in `lib/invoice-ledger.mjs`, repaired fresh database schema creation, imported pre-existing frozen `issued_snapshot` rows into `invoice_documents`, and updated `README.md`, `DEPLOY.md`, and `scripts/test-invoice-snapshot.mjs`.
- **Next.js 15 → 16 migration** *(issue #60)* — bumped to `next@^16.0.0` (Turbopack is now the default bundler). Process + caveats documented in issue #60: config key `middlewareClientMaxBodySize` → `experimental.proxyClientMaxBodySize`; `middleware.ts` → `proxy.ts` with the exported function renamed to `proxy` (Next 16 enforces the export name); action-id discovery in `scripts/test-form-throttle.mjs` and `scripts/test-passkey-challenges.mjs` re-pointed at Turbopack's chunk layout (`.next/server/chunks/ssr/*_actions_mjs_*.js`) with the webpack-era paths kept as fallback. TypeScript 7.x deliberately NOT adopted yet: it drops the `transpileModule` JS API the test hook relies on — decision + trigger conditions in issue #60.
- **Dependency upgrades** (#49, #51, #52) — better-sqlite3 11.10.0 → 13.2.0 (#49), @types/node 22.20.8 → 26.6.12 (#51), @simplewebauthn/server 13.3.3 → 14.2.1 (#52), @types/better-sqlite3 7.6.13 → 9.6.0 — these four bumps landed on main after the v0.0.2 tag but were never recorded here; per DEPLOY.md, better-sqlite3@13+ restores prebuilt-binary coverage for current Node LTS lines (the old v25/v26 ABI gap was an @11-era issue).
- **TypeScript declaration synced** — package.json + lockfile now declare `typescript@^5.9.3`, the version actually installed and in use; the stale `^5.7.0` range is gone. 7.x remains deliberately excluded (it drops the `transpileModule` JS API the test bootstrap needs — see the migration entry above; re-trial conditions in issue #60). README badge + stack table and docs/architecture.md corrected to match; architecture.md also still claimed Next.js 15 — fixed to 16.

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

[Unreleased]: https://github.com/mwbreur/basestack/compare/v0.0.2...main
[v0.0.2]: https://github.com/mwbreur/basestack/compare/v0.0.1...v0.0.2
[v0.0.1]: https://github.com/mwbreur/basestack/releases/tag/v0.0.1
