# BaseStack Documentation Hub

All deep-dive documentation lives right here in `docs/`, next to the code it describes, so it is versioned and reviewed with each change.

## Guides

| Guide | Covers |
|---|---|
| [Architecture](./architecture.md) | Stack, request flow, SQLite WAL storage, media pipeline, custom `server.mjs` |
| [Invoicing & .nl Compliance](./invoicing-and-nl-compliance.md) | Drafts vs. issued snapshots, unified ledger, credit notes, VAT rounding, legacy migration |
| [Workshop Scheduling](./scheduling.md) | Service types, durations, buffers, capacity checks, DST-safe `Europe/Amsterdam` slots, reminders |
| [Security & Abuse Controls](./security-and-abuse-controls.md) | Defense-in-depth auth, WebAuthn SQLite challenges, trusted proxy peer checks, circuit breakers |
| [Deployment & Sub-path](./deployment-and-subpath.md) | Node LTS version, `BASE_PATH` sub-path mounts, `BASESTACK_TRUSTED_PROXY`, backups |
| [Testing & CI](./testing-and-ci.md) | GitHub Actions workflow and the live-server regression scripts |
| [Screenshot Capture Guide](./assets/README.md) | Reserved README screenshot slots and how to capture them with seeded demo data only (issue #129) |
| [Custom Theme Guide](./custom-theme-guide.md) | Token contract, three theme layers (tokens / owner overrides / visitor presets), buttons · fields · layout · effects rules, contrast gates, AI generation workflow |
| [Design System](./design-system.md) | UI styling invariants enforced by `scripts/test-design-tokens.mjs` |
| [Bilingual Localization](./bilingual-localization-plan.md) | Dutch/English rollout: separate language contexts for storefront and back office |
| [Newsletter via Gmail](./GMAIL_NIEUWSBRIEF.md) | Making Admin ▸ Nieuwsbrief send through Gmail or another SMTP server |
| [Temporal Polyfill Audit](./temporal-polyfill-audit.md) | Why `@js-temporal/polyfill` is kept (issue #74) |

## Root Docs & GitHub Hubs

- [README](../README.md) — overview, quickstart, architecture diagram, and collaborators
- [INSTALL.md](../INSTALL.md) — beginner-friendly setup from scratch
- [DEPLOY.md](../DEPLOY.md) — hosting, VPS, reverse proxy, and invoice snapshot migrations
- [CHANGELOG.md](../CHANGELOG.md) — full version history
- [BaseStack Roadmap](../plan.md) — project plan, vision and working rules
- [Discussions](https://github.com/mwbreur/basestack/discussions)
- [CONTRIBUTING.md](../CONTRIBUTING.md) — how to set up, test, and open a PR
- [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) — community standards
- [SECURITY.md](../SECURITY.md) — how to report a vulnerability privately
- [Releases](https://github.com/mwbreur/basestack/releases)

## Collaborators

- **[mwbreur](https://github.com/mwbreur)** — Owner · Admin
- **[Thingsus](https://github.com/Thingsus)** — Collaborator · Write
