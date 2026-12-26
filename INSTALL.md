## Upgrading a live install (issue #66 — one documented, reversible step)

The app applies pending schema migrations automatically at boot (`lib/migrate.ts`, versioned via
`PRAGMA user_version`). Before you pull new code on a machine with real data, take a snapshot:

```bash
npm run backup:snapshot   # copies data/motoschurink.db to .backup-<UTC>-before-migration next to it
```

Then update the code and restart the site. If anything looks wrong afterwards — or you simply want
back — **stop the application completely first** (Ctrl+C for a local process, or stop the Docker
container/service), then restore the database:

```bash
npm run backup:restore    # verifies the snapshot, atomically replaces the DB, re-verifies
```

Do not restore while the app is running. An open SQLite connection can continue writing to the old
database inode, and an active WAL can conflict with the restored database. The restore command uses
a same-filesystem rename for the database swap; keep the application stopped until it completes,
then start it again. The snapshot is retained if validation fails.

Both commands refuse to touch anything if their preconditions aren't met (no snapshot → restore
exits 1 without changing files). `npm test` runs the full acceptance cycle end-to-end
(`scripts/test-restore.sh`): fresh install → seed → snapshot → rewind schema → re-apply migrations →
restore, asserting row counts and a live boot after every phase. CI runs it on every push (see
`.github/workflows/ci.yml`). To prove the whole rebuild path — pristine export of main → fresh
checkout → restore of your data dir → zero local artifacts left behind — run
`bash scripts/test-rebuild-atomic.sh`.
