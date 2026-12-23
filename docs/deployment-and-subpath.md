# Deployment & Sub-path (`BASE_PATH`)

See [INSTALL.md](https://github.com/mwbreur/basestack/blob/main/INSTALL.md) for a beginner walkthrough and [DEPLOY.md](https://github.com/mwbreur/basestack/blob/main/DEPLOY.md) for full server guides.

## Requirements
- **Node.js v20–v24 LTS** (prebuilt `better-sqlite3` binaries target Node ≤24 LTS ABIs).
- Persistent disk for `data/motoschurink.db`, `data/.secret`, and `uploads/`.

## Quick Commands
```bash
npm install
npm run seed         # Idempotent demo data: eigenaar / demo1234
npm run build
npm start            # Launches custom server.mjs
```

## Environment Variables
| Variable | Purpose |
|---|---|
| `BASE_PATH` | Optional sub-path mount prefix (e.g. `/shop`). Redirects are basePath-aware and doubled prefixes self-heal via `307`. |
| `BASESTACK_TRUSTED_PROXY` | Socket peer IP allowed to supply forwarded client IP headers (e.g. `127.0.0.1`). |
| `PORT` | HTTP listen port for `server.mjs`. |

## Backups
Back up the full `data/` directory (including `invoice_documents` and `invoice_legacy` inside `motoschurink.db`) plus `uploads/`.
