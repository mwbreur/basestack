# Changelog

All notable changes to BaseStack are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning is semantic.
**Release version source of truth:** the git tag (`v*`) + GitHub release are authoritative —
the app is self-hosted (deployed via Docker/tarball, no registry), so `package.json`'s version is
not a publishing signal; it is kept in sync with the latest tag at release time. Issue #71.

## [Unreleased]

Changes landed on `main` after [`v0.0.16`](https://github.com/mwbreur/basestack/releases/tag/v0.0.16):

- **Community docs completed (2027-01-02)** — `CODE_OF_CONDUCT.md` (Contributor
  Covenant), a fuller CONTRIBUTING (setup, where to ask, review pace), an
  issue-template config pointing at Discussions and the private security
  route, and a docs hub that lists every guide in `docs/`.
- **Discussion templates + invitation (#135)** — General / Ideas / Q&A /
  Show-and-tell category templates, and the README Support section now
  invites users into Discussions.
- **Donation link (#134)** — optional PayPal support link in the README and
  `.github/FUNDING.yml`.

- **Roadmap + env-file guard sweep (2027-01-02)** — the README roadmap no longer lists the
  December tracks (localization, WhatsApp button, design system, multi-workshop) as "open";
  they all shipped, and the section now points at the actually-open #126/#129. `.gitignore`
  now covers `.env*` (not just `.env.local`, so e.g. `.env.production` cannot be committed
  by accident; `.env.example` stays trackable), and `scripts/test-repo-hygiene.mjs` fails
  if any other env file is tracked, force-adds included.

- **In-admin password change (#130)** — Admin → Passkeys now has a change-password form:
  current password required (wrong attempts count toward the same durable lockout as
  login), new password at least 10 characters and different from the current one.
  A new per-user `session_version` (migration `users-session-version`) is stamped into
  session cookies, so changing the password — in the UI or via the `setpassword` CLI
  recovery path — immediately invalidates every other session while the current device
  is re-issued a fresh cookie and passkeys keep working. Pre-upgrade cookies read as
  version 0, so upgrading logs nobody out. Covered by the new
  `scripts/test-password-change.mjs` regression suite (57 suites total; counts updated
  in README/CONTRIBUTING and drift-guarded as before).

- **Neutral README banner + screenshot slots (#129)** — the README banner is now a designed,
  product-neutral SVG (`docs/assets/banner.svg`, explicitly not a screenshot) instead of the
  first deployment's branded `banner.jpg` with MotoSchurink alt text. `docs/assets/README.md`
  reserves the five storefront/admin screenshot filenames and gives exact capture steps using
  seeded demo data only; real captures are still needed, so #129 stays open. Also fixed the
  stale "all 8 regression scripts" line in `docs/README.md`.

- **INSTALL.md now actually installs** — the README promised a beginner walkthrough "from an empty
  terminal to a running site", but INSTALL.md only contained the upgrade section. It now leads with
  Docker and Node.js install paths, first sign-in checklist and troubleshooting, keeping the
  upgrade/snapshot section below. CONTRIBUTING no longer claims a `demo1234` seed password (seeding
  uses a random password; `scripts/setpassword.mjs` sets yours).
- **SECURITY.md added (#126)** — private vulnerability reporting via GitHub Security Advisories,
  supported versions, scope (passkeys, sessions, customer data, invoicing integrity) and realistic
  hobbyist response expectations; linked from the README security section and documentation table.
- **MIT license added (#125)** — `LICENSE` file, `"license": "MIT"` in `package.json`, and a README
  License section/badge, so other workshops and self-hosters can legally use and adapt BaseStack.
- **Regression-suite counts corrected and drift-guarded** — README details (50 → 56 scripts,
  "41 more" → "47 more") and CONTRIBUTING ("all 8" → "all 56 regression tests") now match the
  56 `scripts/test-*.mjs` suites auto-discovered by `scripts/run-regressions.mjs`;
  `scripts/test-release-metadata.mjs` now asserts the README badge, README summary and
  CONTRIBUTING counts all agree with the on-disk suite count so they cannot drift again.
- **Session-cookie transport documented (PR #120, closes #119)** — docs-only: DEPLOY.md Part 3 gains a
  "Session-cookie transport" subsection covering `COOKIE_SECURE` vs. `X-Forwarded-Proto` behaviour and the
  warning against exposing an HTTP-only admin login to an untrusted network.
- **README synced with shipped features** — admin table extended (customers/CRM, workshop motorcycles,
  parts catalogue & supplier orders, homepage blocks, newsletter); inventory row gains the private
  costs/profit editor; settings row documents module toggles and the wizard's preset-clearing reset (#118);
  storefront section notes the admin-gated, module-hideable content; security section adds the
  session-cookie note.

## [v0.0.16] — 2026-12-29

Changes landed on `main` after [`v0.0.15`](https://github.com/mwbreur/basestack/releases/tag/v0.0.15):

- **Module toggles made real + neutral default branding (PR #118)** — the *Nieuws* and *Blokken* toggles in
  Admin → Modules were dead code; both now actually gate the homepage (news section, and all five block
  sections: gallery/testimonials/faq/about/services). Checkbox labels state the semantics directly
  (*"Verberg …"* — aangevinkt = verborgen). The wizard's *"Herstel standaardinstellingen"* now also clears
  the browser-local `basestack.theme-preset` (localStorage), which previously repainted the dimmed preview
  palette over fresh defaults on every load. All shipped MotoSchurink development assets (banner, logo,
  favicon, showroom hero) are replaced with neutral placeholders that print their required dimensions, so
  a reset-to-defaults install no longer falls back to our in-house branding.

## [v0.0.15] — 2026-12-29

Changes landed on `main` after [`v0.0.14`](https://github.com/mwbreur/basestack/releases/tag/v0.0.14):

- **Motorcycle intake, customers, workshop orders, stock and sales connected (#117)** — recorded after the
  fact: the tag was cut at `eeb50c0` without a changelog entry or metadata sync (fixed in v0.0.16).

## [v0.0.14] — 2026-12-28

Changes landed on `main` after [`v0.0.13`](https://github.com/mwbreur/basestack/releases/tag/v0.0.13):

- **Unified motorcycle editor + profit/costs/stock tracking (PR #116)** — both motorcycle routes share
  one editor (incl. the #102 options checklist). Private **purchase price, costs and potential profit**;
  profit can be calculated from the selling price or solved backwards from a target profit; engine field
  renamed *Motorinhoud*. Costs link to catalogue items (quantity required, stock vs. pending supplier
  order, VAT-inclusive, prompt when missing). Stock movements and receipt of pending supplier orders are
  tracked locally (no external requests). Service-line adds support per-item price/description prompts;
  parts add/save buttons left-aligned. Three additive DB migrations (service prompts, catalogue links,
  pending supplier orders) apply automatically on startup.

## [v0.0.13] — 2026-12-28

Changes landed on `main` after [`v0.0.12`](https://github.com/mwbreur/basestack/releases/tag/v0.0.12):

- **Storefront customizer "Merkmateriaal" rework (owner report 2026-12-28)** — the step's help text no
  longer points "down below" for uploads (the Huisstijl/branding section sits *above* the customizer);
  the broken example thumbnails ("image not found") are replaced by a preview-aware branding resolver
  (`lib/preview-branding.ts`). Every step now has a clear definition, offers **use-existing or
  upload-new** for banner/logo/favicon/footer picks, and each concept-changing choice renders in the
  live concept preview immediately (wizard draft picks ride the `wizpreview` cookie; published assets
  remain the fallback).
- **Scroll-preserving settings save** — `components/KeepScrollOnSave.tsx`: saving from `/admin/settings`
  no longer jumps the page back to the top.
- Public layout/footer/nav refinements bundled with the above (branding resolution unified through
  `resolveBrandingNow()`), plus test-suite updates so `test-brand-picker` guards the new wiring end-to-end.

## [v0.0.12] — 2026-12-28

Changes landed on `main` after [`v0.0.11`](https://github.com/mwbreur/basestack/releases/tag/v0.0.11):

- **Five one-click website themes (PR #115)** — the Websitethema card on `/admin/settings` is now a
  tile gallery of five complete identities (Classic, Showroom, Motorsport, Minimal, and the new
  **Britannia / Racing Green**). One click publishes palette + layout + header/hero bundle together
  (`applyQuickThemeAction`); Websitekleuren mirrors the chosen theme automatically. Themes ship with
  **no branding assets** — logo/banner/favicon/footer are added later under Huisstijl, and every slot
  now shows its recommended dimensions ("between … and … px"; uploads auto-resize to ≤1600×1600).
  All five palettes pass the WCAG contrast contract at module load and in `test-storefront-themes`
  (suite extended with a quick-bundle renderability check); each identity is previewable in the live
  concept viewer via the Appearance customizer.
- **Settings page re-order (PR #115)** — logical grouping per owner request: business info first
  (contact, profile, socials, announcement), then the visual block (theme → homepage presentation →
  Huisstijl → Websitekleuren → live customizer), then functional settings (modules, currency, invoice
  defaults, setup wizard). Currency/invoice-defaults no longer sit between the visual options.

## [v0.0.11] — 2026-12-28

Changes landed on `main` after [`v0.0.10`](https://github.com/mwbreur/basestack/releases/tag/v0.0.10):

- **Server-side invoice mailing (PR #114)** — the "Verstuur" action on `/admin/invoices` now sends a
  real e-mail over the SMTP config stored for the newsletter (Admin ▸ Nieuwsbrief) via a shared
  `lib/invoice-mail.ts`, so the job page and the dedicated invoices page can never drift apart in
  subject/body templates. The recipient address is frozen into the immutable invoice snapshot at
  posting time — re-sends always use the address the factuur was issued with, never a later draft
  edit. Invoices without an address, or installs without SMTP, fall back to a pre-filled `mailto:`.
  New regression `scripts/test-invoice-mail.mjs` (injectable transport; suite now 50 scripts).
- **Settings fold/unfold-all (PR #114)** — "Alles uitklappen" / "Alles inklappen" buttons next to the
  quick-find field on `/admin/settings`; sections hidden by an active search filter are skipped, and
  every state change persists through the existing disclosure storage (survives saves and reloads).
- **Repository went public** — README roadmap wording, badge counts (regressions 32 → 50), release
  links, and the dedicated-invoices row in the admin table refreshed to match reality.

## [v0.0.10] — 2026-12-27

No functional changes landed on `main` after [`v0.0.9`](https://github.com/mwbreur/basestack/releases/tag/v0.0.9):
the queue is empty (all issues #104–#109 closed, zero open PRs). This release records the repository-hygiene
pass of 2026-12-27:

- **Removed** stale remote branches `feat/motorcycle-options-checklist` and
  `feat/service-invoice-address-fields` after verifying their content already lives on `main`
  via earlier squash merges (#102; five-field invoice addresses) — only `main` remains on the remote.

## [v0.0.9] — 2026-12-27

Changes landed on `main` after [`v0.0.8`](https://github.com/mwbreur/basestack/releases/tag/v0.0.8):

- **Dedicated invoices page (#109, PR #111)** — `/admin/invoices` lists every issued invoice and
  credit note (search on customer/number) with print popup and mailto-resend, guarded by the
  `invoices` area: the sales role finally has a complete invoice workflow **without any workshop
  access** (owner decision: model 1 — dedicated read-only view; issuing/crediting/deleting stay on
  the job page). New `listPosted()` projection over the immutable posted snapshots in
  `lib/invoice-ledger.mjs`.
- **Factuur print route hardened (#109)** — deny-by-default: reading any invoice now requires the
  `invoices` or `jobs` area (mechanics unchanged via `jobs`); a role with neither is redirected to
  login, and the ← Terug back-link is hidden without jobs access. Role matrix regression extended.

## [v0.0.8] — 2026-12-27

Changes landed on `main` after [`v0.0.7`](https://github.com/mwbreur/basestack/releases/tag/v0.0.7):

- **Timeline identity hardening (#104)**: customer timeline records no longer merge on a
  name-only match when stronger identifiers conflict — a same-name stranger with a different
  e-mail or phone gets nothing on Jan's timeline. Rows without contact data (invoices, jobs)
  still match on name, so legitimate cross-source discovery is unchanged.
- **Stock idempotency regression (#105)**: new `scripts/test-invoice-stock.mjs` asserts catalog
  stock moves exactly once per *successful* invoice/credit posting and never for rejected
  outcomes (`state` / `stale` / `number` / `draft`) — the regression class PR #103 fixed.
- **Nieuwsbrief guard (#108)**: `/admin/nieuwsbrief` (subscriber list + SMTP config) is now
  guarded by the `settings` area permission via `requireAreaPage("settings")` — hiding the nav
  item was not authorization; covered by `scripts/test-roles.mjs`.
- **Regression DB cleanup (#107)**: `scripts/run-regressions.mjs` deletes
  `data/regression-test.db` (+ WAL/SHM/journal sidecars) on EVERY exit path — success, failing
  script, boot failure or interrupt; the server is fully stopped before deletion. CI fails if an
  artifact remains in `data/`.
- **Release metadata consistency (#106)**: README badge bumped to v0.0.8 (was stale at v0.0.3);
  new `scripts/test-release-metadata.mjs` asserts package.json, README badge and the latest
  CHANGELOG heading agree, so a stale badge can never ship unnoticed.

## [v0.0.7] — 2026-12-26

Changes landed on `main` after [`v0.0.6`](https://github.com/mwbreur/basestack/releases/tag/v0.0.6):

- **Huisstijl per-category directories**: every branding slot now has its own uploads folder —
  `brand/logo`, `brand/favicon`, `brand/banner`, `brand/footer` — and each picker row shows ONLY
  its own category (bike photos stay in `bikes/<id>/`, news in `nieuws/`, blocks in `blocks/`).
  Uploads land in the slot's folder; a tampered cross-category pick redirects with an error.
- **Huisstijl instant apply + delete**: picking a server image applies it on a single thumbnail
  click (no buttons anywhere), and choosing a new file uploads AND applies it immediately — the
  "Uploaden" button is gone. Every tile carries a delete ✕ (with confirmation) that removes the
  image, its thumbnail and name sidecar from disk; deleting the current pick clears the slot so
  no dead reference can survive (`scripts/check-media-integrity.mjs` re-run: zero dead links).
  Also fixes a dead-pick bug: the picked banner (`brand_hero`) was written but never read by the
  public home page — it now wins over legacy `hero.webp`. New ops tool
  `scripts/check-media-integrity.mjs` verifies every DB image reference exists (zero dead links).
- **Admin → Website-instellingen → Huisstijl**: the pick-from-server choosers became a visual
  thumbnail grid — every image anywhere in `uploads/` (site, news, bikes, blocks, inkoop, hero)
  is offered to ALL four slots (logo, favicon, banner, footer), each card showing the actual
  picture with a readable label: the ORIGINAL filename (recorded via a new `.meta.json`
  sidecar at upload time) or the upload date — never a bare hash. Thumbnails are used where
  available; derived `-thumb.webp` files stay un-pickable and un-servable as pick targets.
### Added
- **Settings search & foldable sections** — Admin ▸ Settings gained a search field (NL/EN) that filters every settings entry, and each section is individually foldable with the open state persisted per admin browser (`localStorage`). Keyboard: ↑/↓ walks matches, Enter jumps to the entry and flash-highlights it; "Wis zoekopdracht"/"Clear search" resets.

### Changed
- **Admin pages unified to full width** — the comfortable/compact density toggle was removed (it only ever tightened two table pages and clashed with full-width layouts); all admin pages now render edge-to-edge inside the shell padding, including the settings page's former `max-w-6xl` cap. The remaining screen-comfort preference governs public storefront density only.

### Fixed
- **CI regression scripts read live admin dictionaries** — `test-storefront-themes.mjs` and `test-admin-i18n.mjs` staged key additions through `/tmp` files that CI runners never had, turning every push to `main` red (12 consecutive failures); both now merge the dictionaries in memory at runtime. Gates: tsc clean, build ok, 46/46 regression scripts green.

## [v0.0.6] — 2026-12-26

Changes landed on `main` after [`v0.0.5`](https://github.com/mwbreur/basestack/releases/tag/v0.0.5) (squashed into a single release commit):

### Added / Fixed
- **Published item display style (`fx_display`) honoured** — the home marquee now follows the wizard's step-4 choice instead of staying decorative.
- **Wizard live preview** — real iframe preview via cookie transport; fixed dialog stacking and edge-token drift; basePath-aware iframe + open link.
- **Storefront header & navigation fixes** — sticky brand header collapses to a slim bar on scroll (was 273px tall); "uploads beheren" scrolls to the Huisstijl section; login redirects no longer double-prefix under `BASE_PATH`.
- **Density toggle** made visible across card and list surfaces (superseded in v0.0.7).

## [v0.0.5] — 2026-12-26

Changes landed on `main` after [`v0.0.4`](https://github.com/mwbreur/basestack/releases/tag/v0.0.4):

### Added
- **Storefront Appearance Customizer (guided wizard)** — Admin ▸ Settings ▸ Website-instellingen gained a 5-step guided flow (base theme → brand assets → colors → motion & effects → layout) with a persistent stepper, live desktop/mobile preview canvas, undo/redo, localStorage draft autosave, WCAG contrast checks and a summary review drawer before publishing. One clean JSON snapshot (`storefront_wizard_config`) doubles as the re-load baseline.
- **Showroom storefront theme (PR #93)** — opt-in MotoSchurink Showroom identity on the public site: cinematic hero with owner banner priority, italic display wordmark nav, wide inventory grid, sell-in banner and focused contact CTA; selectable per site without touching inventory or admin. Visitor accent presets now carry their full palette and outrank stale owner overrides (pre-hydration boot script).
- **Newsletter administration** — admin subscriber list with status/filtering, Gmail app-password SMTP delivery setup (with guidance links) and tokenised unsubscribe; NL/EN i18n audit across the slice.

### Fixed
- **Storefront appearance settings now actually apply** — publishing wrote `fx_*`/palette keys nothing consumed on the public side. The root layout now resolves effects and layout per request onto `<body>` data attributes + CSS vars: grid column counts, container width, card corner radius, header variants (logo-left/centered/minimal), scroll-reveal entrances, ambient accent backdrop, card hover feedback and scroll-driven hero parallax — all additive, no-JS-safe and `prefers-reduced-motion`-aware.
- **News articles expand on click** — cards larger than their tile open a full-article dialog (image + body) instead of silently truncating; NL/EN copy.
- **Storefront playground banner images** respect the deployment base path.
- **Atomic database restore** — restore now publishes via atomic rename and INSTALL.md documents the safe offline procedure (PR #94, closes the restore-data-loss footgun).

## [v0.0.4] — 2026-12-26

Changes landed on `main` after [`v0.0.3`](https://github.com/mwbreur/basestack/releases/tag/v0.0.3):

### Added
- **Showroom theme + custom-theme guide** *(PR #93 groundwork)* — the visitor theme picker gained the MotoSchurink Showroom identity as a full-palette preset; `docs/custom-theme-guide.md` documents the token contract, contrast gates and an AI prompt template for authoring new identities.
- **Universal admin branding** — configurable site name drives the admin wordmark, dashboard title and public metadata; logo/favicon/banner uploads wired through `BrandLogo`.
- **Parts catalog / voorraad** — parts inventory module with VAT auto-calculation (excl/incl derivation from `default_vat_rate`), stock-on-issue on workshop jobs, per-article buy-VAT-inclusive flag, wholesaler link and notes; admin pages under Voorraad.
- **Saved-confirmation toast + persistent panels** *(owner request)* — every admin save/apply now shows a small top-centre "Opgeslagen ✓" popup (`actionRedirect` flags `?saved=1`, consumed once, NL/EN); collapsible settings panels keep their open state across saves and reloads instead of folding shut.
- **Upload hardening** *(issue #95)* — 1600×1600 bounding box preserving aspect ratio (tall panoramas can no longer exceed either axis), Sharp input-pixel limit rejecting crafted huge-dimension headers, EXIF orientation honoured, and atomic temp-file publish for full + thumbnail with rollback on every failure path; regression suite covers malformed files, injected thumb failures and parallel-upload concurrency.
- **Streaming media route with private/public split** *(issue #96)* — `/api/media` streams from disk (no whole-file buffering), single-decode traversal validation, immutable public caching only for site/bikes/blocks/nieuws assets; everything else (trade-in photos, request uploads) is deny-by-default private and requires a staff session (`private, no-store`).
- **Customer & motorcycle timelines** *(issue #99, derivation slice)* — chronological history derived entirely from existing enquiries, appointments, notes, workshop jobs and invoice/credit records; shown on the CRM enquiry cards and bike edit pages with server-side role-aware redaction (no financial detail without `invoices`, no contact details without `customers`), every event linking back to its authoritative record.
- **Storefront theme gallery** *(issue #98 slice)* — four dealership identities (Showroom/Premium, Heritage/Classic default, Motorsport, Minimal/Modern) as swatch cards with draft live-preview and contrast-contract validation; publishing bridges into the live `theme_*` override layer until PR #93's full storefront-theme system merges; Classic always restores exactly the shipped tokens.
- **Repo hygiene check** *(issue #97)* — new `scripts/test-repo-hygiene.mjs` flags tracked disposable test roots, machine-specific paths and stray databases under version control; runs in every regression pass.

### Fixed
- **Theme picker dead behind owner colors** — owner overrides rendered on `<body>` shadowed preset vars set on `<html>`, so every picker click and "Standaard" was invisible; presets now set vars with the `important` flag and clearing removes them (precedence: visitor preset > owner override > defaults).
- **Storefront appearance publish stored nothing** — playground form inputs were hand-named (`fx-ambient`, `fx-fixedBackdrop`, …) while the action reads snake_case settings keys, so every lookup missed and publishing silently persisted defaults; field names now derive from `FX_FIELDS` with a drift guard in the regression suite.
- **Tracked test artifacts removed** *(issue #97)* — three `.categories-test-*` disposable roots (with `node_modules` symlinks back into the repo) deleted from version control; all 17 affected suites now create their root under the OS temp dir with unconditional cleanup, verified on injected failure paths.
- **Rewind-safe parts migrations** — the parts-catalog migrations ran unguarded `ALTER TABLE ADD/RENAME COLUMN`, which crashed boot of any install whose `user_version` was rewound below them (`duplicate column name`); every step is now conditional (column-existence checks + renamed-target awareness), so re-apply is a clean no-op as the restore suite demands.

### Changed
- **Test suite** — 32 → 39 suites: upload hardening, media route, repo hygiene, storefront themes, timelines, branding and parts catalog added; all disposable test roots standardized under OS temp dirs with guaranteed cleanup.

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


