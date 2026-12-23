# Testing & CI

Every push and pull request to `main` runs `.github/workflows/ci.yml`:
1. `npm ci`
2. `npx tsc --noEmit`
3. `npm run build`
4. `npm run seed` (idempotent demo data)
5. `node scripts/run-regressions.mjs`

Run the same pipeline locally with:
```bash
npm test
```

## Regression Scripts (`scripts/test-*.mjs`)

`scripts/run-regressions.mjs` boots an isolated production server (`server.mjs`) on a free port, clears abuse-control state between scripts, and runs all **8** test suites:

1. `test-client-address.mjs` — trusted proxy socket peer validation
2. `test-form-throttle.mjs` — per-client HMAC buckets, concurrency, and circuit breakers
3. `test-inkoop-uploads.mjs` — multi-photo trade-in body limits and aggregate caps
4. `test-invoice-ledger.mjs` — unified ledger math, normalized unique numbering, credit reversals
5. `test-invoice-snapshot.mjs` — immutable issuance, legacy import, edit/delete guards
6. `test-login-failures.mjs` — exact single-count failed login and durable lockout
7. `test-passkey-challenges.mjs` — SQLite passkey challenge persistence, expiry, consume-once
8. `test-scheduling.mjs` — capacity checks, DST-safe slots, buffers, cancellation release
