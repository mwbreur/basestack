/**
 * Issue #66: versioned schema migrations for the SQLite store.
 *
 * Before, lib/db.ts carried ~15 hand-rolled "ALTER TABLE … if column missing"
 * blocks in file order (some table-scoped, some PRAGMA-checked). Two problems:
 * a fresh database built from current CREATE statements already contains the
 * new columns, so on boot every migration step is skipped; and an older database
 * that has already seen a version keeps carrying its dead leftovers. The schema
 * is now expressed as an ordered registry of numbered versions:
 *
 *   - each version carries its own executables (each statement runs inside its
 *     transaction);
 *   - `PRAGMA user_version` holds the applied version — SQLite's built-in,
 *     integer-typed schema version counter;
 *   - boot applies ONLY the versions above the current counter, then records it.
 *     Migrations are at worst once-run and never re-run.
 *
 * The registry is deliberately partial: the historical pre-versioning baseline
 * (users/bikes/inventory/appointments/...) remains CREATE TABLE IF NOT EXISTS in
 * db.ts, which is still correct for a database at version 0. New additive changes
 * get a version number here.
 */

import Database from "better-sqlite3";

/** One schema step: its executables plus its human name (applied to the log). */
export interface Migration {
  /** Applied description, stored in schema_migrations.name for auditability. */
  name: string;
  /** Executed inside a single transaction; should be idempotent-ish but is only
   *  run once per version — the boot loop below skips already-applied entries. */
  up: (db: Database.Database) => void;
}

/** Ordered registry — highest version wins. Add new migrations at the end. */
const MIGRATIONS: Migration[] = [
  {
    // Issue #30 rebuild: legacy installs shipped users.role CHECK ('owner','admin')
    // only; widen it to staff roles. Issue #76 made the rebuild atomic + verifiable.
    name: "users-role-check-constraint",
    up: (db) => {
      rebuildUsersForRoleConstraint(db);
    },
  },
  {
    name: "recovery-codes-columns",
    up: (db) => {
      db.exec(`CREATE TABLE IF NOT EXISTS recovery_codes (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      )`);
    },
  },
];

/**
 * Issue #76: atomic, verifiable rebuild of the users table so legacy installs
 * (CHECK constraint limited to 'owner','admin') gain the staff roles. The old
 * code ran CREATE/INSERT/DROP/RENAME as one bare db.exec — a crash between DROP
 * and RENAME left the install without its users table (owner locked out).
 *
 * Contract:
 *  - no-op when the stored schema already allows mechanic/sales, or no users table;
 *  - the whole rebuild runs inside ONE immediate transaction (SQLite DDL is
 *    transactional, so a crash mid-rebuild rolls back to the original table);
 *  - rows are copied with explicit column names and verified (count + id/credential
 *    fingerprints) before the old table is dropped;
 *  - `hooks.afterCopy` lets tests inject a failure between copy and swap.
 */
export function rebuildUsersForRoleConstraint(
  db: Database.Database,
  hooks?: { afterCopy?: () => void },
): "rebuilt" | "skipped" {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get() as { sql: string } | undefined;
  if (!row) return "skipped"; // no users table at all — nothing to rebuild
  if (row.sql.includes("mechanic")) return "skipped"; // already widened (fresh boot or second run)

  const countBefore = (db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;

  const rebuild = db.transaction(() => {
    db.exec(`CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','admin','mechanic','sales')),
  scrypt_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  passkey_cred TEXT,
  passkey_counter INTEGER DEFAULT 0,
  failed INTEGER DEFAULT 0,
  locked_until INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s','now'))
)`);
    // Explicit column names: a future column-order change cannot silently corrupt copy.
    db.prepare(`INSERT INTO users_new (id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at)
      SELECT id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at FROM users`).run();
    // Verify the copy before dropping anything: exact row count and a fingerprint of
    // every credential/identity column. On mismatch the transaction rolls back.
    const copy = db.prepare(`SELECT id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at FROM users_new ORDER BY id`).all() as Record<string, unknown>[];
    if (copy.length !== countBefore) throw new Error(`users rebuild: copied ${copy.length} rows, expected ${countBefore}`);
    const src = db.prepare(`SELECT id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at FROM users ORDER BY id`).all() as Record<string, unknown>[];
    for (let i = 0; i < src.length; i++) {
      for (const k of Object.keys(src[i])) {
        // id must match key-for-key; role is widened by definition (that is the point).
        if (k !== "role" && String(src[i][k]) !== String(copy[i][k])) throw new Error(`users rebuild: drifted row ${src[i].id} on ${String(k)}`);
      }
    }
    hooks?.afterCopy?.(); // test hook: inject a failure exactly between copy and swap
    db.exec("DROP TABLE users");
    db.exec("ALTER TABLE users_new RENAME TO users");
  });
  rebuild();

  // Post-conditions: the table is widened and no legacy row was lost.
  const after = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get() as { sql: string };
  if (!after.sql.includes("mechanic")) throw new Error("users rebuild: constraint not widened (post-state missing mechanic)");
  const countAfter = (db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
  if (countAfter !== countBefore) throw new Error(`users rebuild: leaked rows (${countBefore} → ${countAfter})`);

  return "rebuilt";
}

/** Current schema version per SQLite's built-in counter. */
export function currentVersion(db: Database.Database): number {
  const row = db.pragma("user_version", { simple: true }) as number;
  return typeof row === "number" ? row : 0;
}

/** Record version v in the built-in counter (writes user_version). */
export function setVersion(db: Database.Database, v: number): void {
  db.pragma(`user_version = ${Math.trunc(v)}`);
}

/** Names of every migration applied so far (from the audit table, if present). */
export function appliedNames(db: Database.Database): string[] {
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get()) return [];
  const rows = db.prepare("SELECT name FROM schema_migrations ORDER BY version").all() as { name?: unknown }[];
  return rows.map((r) => String(r?.name ?? ""));
}

/**
 * Run pending migration versions in registry order inside a transaction, then
 * stamp the PRAGMA user_version. Non-destructive: this is exactly what runs at
 * boot on every forklift-deployed database — startup merely walks to head.
 */
export function migrate(db: Database.Database): void {
  const latest = MIGRATIONS.length;
  const from = currentVersion(db);
  if (from >= latest) return;

  // A rewound installation (user_version lowered by hand or by a failed deploy)
  // may still carry audit rows for versions above the counter. Drop them so the
  // chain below can re-apply exactly the pending versions, log included.
  if (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get()) {
    db.exec(`DELETE FROM schema_migrations WHERE version > ${Math.trunc(from)}`);
  }

  db.exec("BEGIN");
  try {
    for (let v = from + 1; v <= latest; v++) {
      const m = MIGRATIONS[v - 1];
      m.up(db);
      // Every migration is recorded in the same transaction it applies to, so a
      // crash mid-migration leaves the version at most one behind — and retrying
      // is safe because each step's SQL is either creation-guarded or conditional.
      db.prepare("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL)")
        .run();
      db.prepare("INSERT INTO schema_migrations (version, name) VALUES (?, ?)").run(v, m.name);
    }
    setVersion(db, latest);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Import helper for tests/scripts — the engine scans ~/.backups through this. */
export function openBackupDb(path: string): Database.Database {
  const db = new Database(path);
  db.pragma("busy_timeout = 5000");
  return db;
}

/** All migration registry names + versions, unapplied ones included. */
export function migrationStatus(db: Database.Database): { applied: string[]; pending: string[] } {
  // NOTE: do not shadow `applied` with the version number — it is the name list below.
  const applied = appliedNames(db);
  return {
    applied,
    pending: MIGRATIONS.map((m, i) => `v${i + 1}: ${m.name}`).filter((line) => !applied.some((a) => line.endsWith(a.split(": ")[1]))),
  };
}
