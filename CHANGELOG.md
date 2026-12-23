# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning is semantic.

## [v0.0.1] — 2026-12-23

First tagged release of BaseStack: a complete small-business website + admin suite in one
Next.js 15 app (SQLite storage, WebAuthn auth, no external services required).

### Added
- **Public site** — pages, contact form, nieuws feed with photo uploads, voorraad and motoren catalogues
- **Admin panel** (`/admin`) — CRM (inkoop-inbox, afspraak/appointments per customer case with timestamped notes),
  nieuws management with image upload, service jobs & facturen (.nl-required fields: KvK, BTW, IBAN, payment terms,
  per-factuur overrides), settings for contact/social/branding/colors — all runtime-configurable, no rebuild needed
- **Auth** — password login with lockout-aware rate limiting, optional WebAuthn/passkey support, stateless HS256
  session cookies (jose); seeded owner account via `npm run seed` (eigenaar / demo1234)
- **Docs** — INSTALL.md (complete-beginner walkthrough), DEPLOY.md (hosted vs own-server, including sub-path
  deployment via BASE_PATH, Part 2C)

### Fixed — issues #2–#6, all closed at this tag
- **Critical:** wrong credentials created a valid admin session. `actionRedirect()` is async but was called
  without `await` at every call site, so error paths fell through to `createSession`. All action files now await
  it; verified empirically (wrong creds → 303 error page, no cookie). *(5fd3e52)*
- **Rate limiting** (issue #4): key is now per-account only — the spoofable client-supplied `x-forwarded-for`
  was dropped (attackers could mint fresh buckets by rotating the header). Durable lockout state (failed count,
  locked_until) lives in SQLite and survives restarts; the in-memory map is a soft throttle on top. *(5fd3e52)*
- **Defense-in-depth** (issue #3): every mutating server action calls `requireAdmin()` itself (crm, nieuws) —
  the layout-level guard alone was a single point of failure. Authed-user redirect on `/admin/login` (issue #5)
  and passkey sub-path fix (PasskeyButton used raw `location.assign("/admin")`, bypassing basePath → 404 after
  passkey login; now `useRouter().push()`). *(1204bea)*
- **Sub-path deployments**: basePath-aware redirects in middleware/actions, double-basePath fix for JS-enabled
  browsers (mode-aware `lib/actionRedirect.ts`), full source audit — no hardcoded paths remain. *(dad6633, 6b1c5c2, 1819b00)*
- **better-sqlite3 ABI** (issue #2): DEPLOY.md troubleshooting row — prebuilt binaries exist for Node v22/v24
  ABIs only; pin Node ≤24 LTS or rebuild from source. *(1ca5c84)*

[v0.0.1]: https://github.com/mwbreur/basestack/releases/tag/v0.0.1