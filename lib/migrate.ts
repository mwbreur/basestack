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

/** True when `table` currently has column `col` (PRAGMA table_info). */
export function hasColumn(db: Database.Database, table: string, col: string): boolean {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name?: string }[]).some((c) => c.name === col);
}

/** ADD COLUMN only when missing — SQLite has no IF NOT EXISTS for columns, and a
 *  rewound user_version (scripts/test-restore.sh) re-runs already-applied steps. */
export function addColumnIfMissing(db: Database.Database, table: string, col: string, decl: string): void {
  if (!hasColumn(db, table, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${decl}`);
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
  {
    // Article fields on the parts catalog: buy-in cost, VAT incl/excl reference prices,
    // stock count and a wholesaler link. price_cents stays the sale price used by
    // invoicing/templates; the new columns are purchase/stock metadata managed under
    // Voorraad → Onderdelencatalogus. Nullable VAT columns keep "not entered" distinct
    // from €0,00. ADD COLUMN is guarded per column so a rewound user_version can
    // re-apply this version without "duplicate column name" (boot contract: every step
    // conditional — see scripts/test-restore.sh).
    name: "parts-catalog-article-fields",
    up: (db) => {
      addColumnIfMissing(db, "parts_catalog", "buy_price_cents", "INTEGER NOT NULL DEFAULT 0");
      // The two legacy VAT names are only created while the table is still in its
      // pre-parts shape: once a later version renamed them to buy_price_incl_cents /
      // sale_price_excl_cents, re-adding them would collide on that rename again.
      if (!hasColumn(db, "parts_catalog", "vat_incl_cents") && !hasColumn(db, "parts_catalog", "buy_price_incl_cents")) {
        db.exec(`ALTER TABLE parts_catalog ADD COLUMN vat_incl_cents INTEGER`);
      }
      if (!hasColumn(db, "parts_catalog", "vat_excl_cents") && !hasColumn(db, "parts_catalog", "sale_price_excl_cents")) {
        db.exec(`ALTER TABLE parts_catalog ADD COLUMN vat_excl_cents INTEGER`);
      }
      addColumnIfMissing(db, "parts_catalog", "stock_qty", "INTEGER NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "parts_catalog", "wholesaler_url", "TEXT NOT NULL DEFAULT ''");
    },
  },
  {
    // VAT amounts become auto-calculated instead of hand-entered: the buy-in price
    // excl. (input) drives the incl. amount, the sale price incl. (the invoice price,
    // input) drives the excl. amount — both derived from the site's default_vat_rate
    // setting (21% fallback). Columns are renamed to match their new meaning, a
    // notitie column is added, and existing rows are backfilled where derivable.
    name: "parts-catalog-vat-autocalc-notitie",
    up: (db) => {
      // Renames are conditional too: on a rewound re-apply the old column names are
      // already gone, and RENAME would fail with "no such column".
      if (hasColumn(db, "parts_catalog", "vat_incl_cents")) {
        db.exec(`ALTER TABLE parts_catalog RENAME COLUMN vat_incl_cents TO buy_price_incl_cents`);
      }
      if (hasColumn(db, "parts_catalog", "vat_excl_cents")) {
        db.exec(`ALTER TABLE parts_catalog RENAME COLUMN vat_excl_cents TO sale_price_excl_cents`);
      }
      addColumnIfMissing(db, "parts_catalog", "notitie", "TEXT NOT NULL DEFAULT ''");
      const row = db.prepare(`SELECT value FROM settings WHERE key = 'default_vat_rate'`).get() as { value?: string } | undefined;
      const pct = row?.value != null && /^\d{1,3}(\.\d{1,2})?$/.test(row.value.trim()) ? Math.min(100, Number(row.value)) : 21;
      db.exec(`UPDATE parts_catalog SET buy_price_incl_cents = ROUND(buy_price_cents * (1 + ${pct / 100})) WHERE buy_price_incl_cents IS NULL AND buy_price_cents > 0`);
      db.exec(`UPDATE parts_catalog SET sale_price_excl_cents = ROUND(price_cents / (1 + ${pct / 100})) WHERE sale_price_excl_cents IS NULL`);
    },
  },
  {
    // Some articles are bought VAT-INCLUSIVE, others excl. A per-article flag records which
    // amount was actually entered: buy_price_cents stays the excl. amount and
    // buy_price_incl_cents the incl. amount either way — only the derivation direction flips
    // (excl → ×factor gives incl; incl → ÷factor gives excl). Every existing row was entered
    // excl., so the DEFAULT 0 keeps their meaning intact.
    name: "parts-catalog-buy-vat-incl",
    up: (db) => {
      addColumnIfMissing(db, "parts_catalog", "buy_vat_incl", "INTEGER NOT NULL DEFAULT 0");
    },
  },
  {
    name: "motorcycle-options",
    up: (db) => {
      db.exec(`CREATE TABLE IF NOT EXISTS bike_options (
        bike_id INTEGER NOT NULL REFERENCES bikes(id) ON DELETE CASCADE,
        option_key TEXT NOT NULL,
        PRIMARY KEY (bike_id, option_key)
      )`);
    },
  },
  {
    name: "parts-service-prompts",
    up: (db) => {
      addColumnIfMissing(db, "parts_catalog", "ask_price", "INTEGER NOT NULL DEFAULT 0");
      addColumnIfMissing(db, "parts_catalog", "ask_description", "INTEGER NOT NULL DEFAULT 0");
    },
  },
  {
    name: "bike-cost-catalog-links",
    up: (db) => {
      db.exec(`CREATE TABLE IF NOT EXISTS bike_costs (
        bike_id INTEGER NOT NULL REFERENCES bikes(id) ON DELETE CASCADE,
        position INTEGER NOT NULL, description TEXT NOT NULL, cents INTEGER NOT NULL,
        PRIMARY KEY(bike_id, position))`);
      addColumnIfMissing(db, "bike_costs", "part_id", "INTEGER REFERENCES parts_catalog(id) ON DELETE RESTRICT");
      addColumnIfMissing(db, "bike_costs", "qty", "INTEGER NOT NULL DEFAULT 1 CHECK(qty > 0)");
      db.exec("CREATE INDEX IF NOT EXISTS bike_cost_part ON bike_costs(part_id)");
    },
  },
  {
    name: "bike-cost-supplier-orders",
    up: (db) => {
      addColumnIfMissing(db, "bike_costs", "pending", "INTEGER NOT NULL DEFAULT 0 CHECK(pending IN (0,1))");
    },
  },
  {
    name: "customer-directory",
    up: (db) => {
      db.exec(`CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        first_name TEXT NOT NULL, last_name TEXT NOT NULL, company TEXT NOT NULL,
        phone TEXT NOT NULL, email TEXT NOT NULL, city TEXT NOT NULL, postcode TEXT NOT NULL,
        street TEXT NOT NULL, house_number TEXT NOT NULL, addition TEXT NOT NULL, notes TEXT NOT NULL,
        name_key TEXT NOT NULL, phone_key TEXT NOT NULL, email_key TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
        revision INTEGER NOT NULL DEFAULT 1,
        CHECK (first_name <> '' OR last_name <> '' OR company <> '')
      );
      CREATE INDEX IF NOT EXISTS customer_names ON customers(name_key);
      CREATE INDEX IF NOT EXISTS customer_phones ON customers(phone_key);
      CREATE INDEX IF NOT EXISTS customer_emails ON customers(email_key);`);
    },
  },
  {
    name: "motorcycle-registration",
    up(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS bike_registration(
        bike_id INTEGER PRIMARY KEY REFERENCES bikes(id) ON DELETE CASCADE,
        owner TEXT NOT NULL CHECK(owner IN ('company','customer','unknown')),
        purpose TEXT NOT NULL CHECK(purpose IN ('stock','workshop','personal','parts')),
        customer_id INTEGER REFERENCES customers(id) ON DELETE RESTRICT,
        imported INTEGER NOT NULL, foreign_plate TEXT NOT NULL, country TEXT NOT NULL,
        notes TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
        archived INTEGER NOT NULL DEFAULT 0,
        CHECK(customer_id IS NULL OR owner='customer'),
        CHECK(owner='company' OR purpose='workshop')
      );
      CREATE INDEX IF NOT EXISTS registration_customer ON bike_registration(customer_id);
      CREATE TABLE IF NOT EXISTS bike_owners(
        id INTEGER PRIMARY KEY, bike_id INTEGER NOT NULL REFERENCES bikes(id) ON DELETE RESTRICT,
        owner TEXT NOT NULL, customer_id INTEGER REFERENCES customers(id),
        since INTEGER NOT NULL DEFAULT (unixepoch()), ended INTEGER
      );
      CREATE UNIQUE INDEX IF NOT EXISTS current_owner ON bike_owners(bike_id) WHERE ended IS NULL;
      CREATE VIEW IF NOT EXISTS sales_stock AS SELECT b.* FROM bikes b LEFT JOIN bike_registration r ON r.bike_id=b.id
        WHERE r.bike_id IS NULL OR (r.owner='company' AND r.purpose='stock' AND r.archived=0);
      CREATE VIEW IF NOT EXISTS public_bikes AS SELECT id,slug,make,model,year,price_cents,mileage,engine_cc,power_kw,status,description,
        '' frame_number,'' kenteken,created_at,category_id,hidden FROM sales_stock WHERE hidden=0;`);
    },
  },
  {
    name: "work-order-intake",
    up(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS work_links(
        job_id INTEGER PRIMARY KEY REFERENCES service_jobs(id) ON DELETE CASCADE,
        customer_id INTEGER REFERENCES customers(id) ON DELETE RESTRICT,
        internal INTEGER NOT NULL DEFAULT 0 CHECK(internal IN (0,1)),
        reading INTEGER, unit TEXT NOT NULL DEFAULT 'km', fuel TEXT, keys INTEGER,
        damage TEXT NOT NULL DEFAULT '', remarks TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS work_by_customer ON work_links(customer_id);
      CREATE INDEX IF NOT EXISTS work_by_bike ON service_jobs(bike_id);
      CREATE TABLE IF NOT EXISTS intake_photos(
        id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES service_jobs(id) ON DELETE CASCADE,
        path TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS job_statuses(
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, position INTEGER NOT NULL DEFAULT 0
      );`);
      if (!db.prepare("SELECT 1 FROM job_statuses LIMIT 1").get()) {
        const insert=db.prepare("INSERT INTO job_statuses(name,position) VALUES(?,?)");
        ["Aangemeld","Diagnose","Wacht op goedkeuring","Wacht op onderdelen","In behandeling","Gereed","Afgehaald","Geannuleerd"]
          .forEach((name,index)=>insert.run(name,index));
      }
    },
  },
  {
    name: "odometer-and-internal-costs",
    up(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS odometer (
        id INTEGER PRIMARY KEY, bike_id INTEGER NOT NULL REFERENCES bikes(id),
        job_id INTEGER REFERENCES service_jobs(id), reading INTEGER NOT NULL CHECK(reading>=0),
        unit TEXT NOT NULL CHECK(unit IN ('km','mi')), km INTEGER NOT NULL,
        source TEXT NOT NULL, recorded_at INTEGER NOT NULL DEFAULT (unixepoch()),
        reason TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS readings_for_bike ON odometer(bike_id,id);
      CREATE TABLE IF NOT EXISTS work_costs (
        job_id INTEGER NOT NULL REFERENCES service_jobs(id), bike_id INTEGER NOT NULL REFERENCES bikes(id),
        position INTEGER NOT NULL, description TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents>=0),
        part_id INTEGER REFERENCES parts_catalog(id) ON DELETE RESTRICT,
        qty INTEGER NOT NULL CHECK(qty>0), pending INTEGER NOT NULL CHECK(pending IN (0,1)),
        PRIMARY KEY(job_id,position)
      );
      CREATE INDEX IF NOT EXISTS costs_for_bike ON work_costs(bike_id);
      CREATE TABLE IF NOT EXISTS bike_time (
        bike_id INTEGER NOT NULL REFERENCES bikes(id), job_id INTEGER NOT NULL DEFAULT 0,
        position INTEGER NOT NULL, description TEXT NOT NULL, hundredths INTEGER NOT NULL CHECK(hundredths>0),
        rate INTEGER NOT NULL CHECK(rate>=0), deduct INTEGER NOT NULL CHECK(deduct IN (0,1)),
        PRIMARY KEY(bike_id,job_id,position)
      );
      CREATE TABLE IF NOT EXISTS void_work (job_id INTEGER PRIMARY KEY REFERENCES service_jobs(id));
      `);
      if(db.prepare("SELECT 1 FROM pragma_table_info('service_jobs') WHERE name='status'").get())
        db.exec(`INSERT OR IGNORE INTO void_work SELECT j.id FROM service_jobs j JOIN work_links w ON w.job_id=j.id JOIN job_statuses s ON s.id=j.status
        WHERE w.internal=1 AND s.name='Geannuleerd';`);
      if (!db.prepare("SELECT 1 FROM odometer LIMIT 1").get()) {
        db.exec(`INSERT INTO odometer(bike_id,reading,unit,km,source,recorded_at)
          SELECT id,mileage,'km',mileage,'registration',created_at FROM bikes;
          INSERT INTO odometer(bike_id,job_id,reading,unit,km,source,recorded_at)
          SELECT b.id,j.id,w.reading,w.unit,ROUND(w.reading*CASE w.unit WHEN 'mi' THEN 1.609344 ELSE 1 END),'intake',j.created_at
          FROM work_links w JOIN service_jobs j ON j.id=w.job_id JOIN bikes b ON b.id=j.bike_id
          WHERE w.reading IS NOT NULL ORDER BY j.created_at,j.id;`);
      }
    },
  },
  {
    name: "motorcycle-transactions",
    up(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS bike_deals (
        id INTEGER PRIMARY KEY,
        bike_id INTEGER NOT NULL REFERENCES bikes(id),
        kind TEXT NOT NULL CHECK(kind IN ('purchase','trade','sale')),
        day TEXT NOT NULL,
        customer_id INTEGER REFERENCES customers(id),
        amount INTEGER NOT NULL CHECK(amount>=0),
        currency TEXT NOT NULL,
        purchase INTEGER, expenses INTEGER, margin INTEGER,
        destination TEXT NOT NULL, snapshot TEXT NOT NULL,
        actor TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );
      CREATE INDEX IF NOT EXISTS deals_for_bike ON bike_deals(bike_id,id);
      CREATE TABLE IF NOT EXISTS settled_jobs (
        job_id INTEGER PRIMARY KEY REFERENCES service_jobs(id),
        deal_id INTEGER NOT NULL REFERENCES bike_deals(id)
      );`);
    },
  },
  {
    name: "motorcycle-intake",
    up(db) {
      db.exec("CREATE TABLE IF NOT EXISTS bike_makes(name TEXT PRIMARY KEY COLLATE NOCASE)");
      // Amsterdam is UTC+1 at the turn of the year. Leave old records intact.
      for (const [name, event] of [["insert","INSERT"],["update","UPDATE OF year"]]) {
        db.exec(`CREATE TRIGGER IF NOT EXISTS bike_year_${name} BEFORE ${event} ON bikes
          WHEN typeof(NEW.year)<>'integer' OR NEW.year<1900 OR NEW.year>CAST(strftime('%Y','now','+1 hour') AS INTEGER)
          BEGIN SELECT RAISE(ABORT,'invalid bike production year'); END;`);
      }
    },
  },
  {
    // Issue #130: per-user session version. Password changes (in-admin or via the
    // setpassword CLI) bump it; session cookies carry the version they were issued
    // under, so every other session is invalidated immediately. Existing rows and
    // pre-upgrade cookies both read as version 0, so upgrading logs nobody out.
    name: "users-session-version",
    up(db) {
      addColumnIfMissing(db, "users", "session_version", "INTEGER NOT NULL DEFAULT 0");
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
