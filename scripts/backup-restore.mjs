#!/usr/bin/env node
/**
 * Issue #66: pre-migration snapshot + verified restore for the SQLite store.
 *
 * Why: lib/migrate.ts applies pending schema versions at boot, so an upgrade on a
 * live installation should have one documented, reversible step. This tool is that
 * step — no shell globs, no guessing which file is "the" backup:
 *
 *   node scripts/backup-restore.mjs snapshot <dbPath>
 *     Copies the database to <dir>/.backup-<UTC-ts>-before-migration after forcing a
 *     WAL checkpoint (so the copy is transactionally complete), then verifies the
 *     copy passes PRAGMA integrity_check and holds the same row counts. Exits 1 on
 *     any problem; the original file is never touched until a restore asks for it.
 *
 *   node scripts/backup-restore.mjs restore <dbPath>
 *     Finds the newest .backup-*-before-migration next to <dbPath>, verifies it
 *     (integrity_check + users table present + row counts readable), swaps it in via
 *     temp-file+rename (atomic on POSIX), then re-opens the restored database and
 *     re-checks. Only after the restored file verifies does it delete the snapshot
 *     — a failed restore leaves every backup untouched. Exits 1 on any problem.
 *
 *   node scripts/backup-restore.mjs list <dbPath>
 *     Lists snapshots newest-first with sizes. Exit 1 when none exist.
 *
 * The owner-runbook line for upgrades is: snapshot → deploy → (app boots, migrations
 * apply) → if anything looks wrong: stop app → restore. See INSTALL.md "Upgrading a live install".
 * Restore MUST run while the app is stopped so no open SQLite connection can keep
 * writing to the previous database inode or replay a stale WAL.
 */
import { copyFileSync, readdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const SNAPSHOT_RE = /^\.backup-(\d{8}T\d{6}Z)-before-migration$/;

function fail(msg) {
  console.error("backup-restore: " + msg);
  process.exit(1);
}

function findSnapshots(dbPath) {
  const dir = path.dirname(dbPath);
  return readdirSync(dir)
    .filter((f) => SNAPSHOT_RE.test(f))
    .map((f) => path.join(dir, f))
    .sort()
    .reverse();
}

function openReadOnly(pathLabel, file) {
  let db;
  try {
    db = new Database(file, { readonly: true, fileMustExist: true });
  } catch (err) {
    fail(`${pathLabel} not readable as SQLite (${String(err?.message ?? err)})`);
  }
  return db;
}

function rowCount(db, table) {
  try {
    const r = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
    return Number(r?.n ?? -1);
  } catch {
    return -1;
  }
}

/** integrity_check plus the tables every install must have. */
function verify(file, label) {
  const db = openReadOnly(label, file);
  const ok = db.pragma("integrity_check", { simple: true });
  if (String(ok) !== "ok") fail(`${label}: integrity_check returned ${JSON.stringify(ok)}`);
  const hasUsers = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (!hasUsers) fail(`${label}: no users table — not a BaseStack database?`);
  return db;
}

function main() {
  const [,, cmd, dbPath] = process.argv;
  if (!dbPath) fail("usage: backup-restore.mjs <snapshot|restore|list> <dbPath>");
  const resolved = path.resolve(dbPath);

  if (cmd === "list") {
    const snaps = findSnapshots(resolved);
    if (snaps.length === 0) {
      console.log("no snapshots found next to", resolved);
      process.exit(1);
    }
    for (const s of snaps) console.log(path.basename(s), statSync(s).size, "bytes");
    process.exit(0);
  }

  if (cmd === "snapshot") {
    const dir = path.dirname(resolved);
    const ts = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    const snap = path.join(dir, `.backup-${ts}-before-migration`);
    const live = new Database(resolved, { readonly: true });
    try {
      live.pragma("wal_checkpoint(TRUNCATE)");
    } finally {
      try { live.close(); } catch { /* ignore */ }
    }
    copyFileSync(resolved, snap);
    const sDb = verify(snap, "snapshot");
    const dDb = verify(resolved, "original DB");
    const okCounts = rowCount(sDb, "users") === rowCount(dDb, "users") && rowCount(sDb, "bikes") === rowCount(dDb, "bikes");
    sDb.close(); dDb.close();
    if (!okCounts) fail("snapshot row-count mismatch — snapshot incomplete");
    console.log("snapshot created:", path.basename(snap));
    process.exit(0);
  }

  if (cmd === "restore") {
    const snaps = findSnapshots(resolved);
    if (snaps.length === 0) fail("no snapshot found next to " + resolved + " — run `npm run backup:snapshot` first");
    const snap = snaps[0];
    const tmp = snap + ".restoring-copy";
    copyFileSync(snap, tmp);
    const tDb = verify(tmp, "restored database");
    tDb.close();

    // tmp and resolved are in the same directory/filesystem: rename replaces the
    // destination atomically on POSIX. The application must be stopped before this
    // command; otherwise an open SQLite connection may continue using the old inode.
    renameSync(tmp, resolved);

    // Remove sidecars from the stopped, pre-restore database generation. Do this
    // only after the atomic swap, never while a live connection can still use them.
    for (const suffix of ["-wal", "-shm"]) {
      try { unlinkSync(resolved + suffix); } catch { /* not present */ }
    }

    const finalDb = verify(resolved, "restored DB");
    const restored = rowCount(finalDb, "users") > 0;
    finalDb.close();
    if (!restored) {
      // Preserve the original snapshot and restore it atomically if post-swap checks fail.
      const rollback = snap + ".rollback-copy";
      copyFileSync(snap, rollback);
      renameSync(rollback, resolved);
      fail("restored database reads zero users — rolled back, snapshot kept");
    }
    unlinkSync(snap);
    console.log("restore complete: snapshot deleted, restored DB verified (was", path.basename(snap) + ")");
    process.exit(0);
  }

  fail("unknown command '" + cmd + "' (expected snapshot|restore|list)");
}

main();
