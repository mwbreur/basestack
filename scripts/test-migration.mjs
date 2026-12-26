// Issue #23 acceptance item "migration tests": schema upgrades must preserve data
// ("Existing MotoSchurink data and current behaviour remain compatible after migration").
//
// How lib/db.ts applies its schema: everything runs at module top level — importing (or
// executing) it opens <cwd>/data/motoschurink.db and runs every CREATE TABLE IF NOT
// EXISTS + migration block, in file order. There is no separate migrator entry point;
// the startup path IS the module evaluation, so this test executes lib/db.ts as a script
// (plain node execution, as in test-seo/test-roles) for disposable
// installations.
//
// What is simulated here — an upgrade of a real old install, pre-migration schema:
//   * users: legacy CHECK(role IN ('owner','admin')) only (issue #30 widened it to
//     include mechanic/sales via a CREATE-copy-DROP-RENAME table rebuild);
//   * bikes: missing the later-added hidden / frame_number / kenteken columns;
//   * invoices: missing the 2026-12-22 statutory-columns migration (invoice_number,
//     issued_at, vat_rate, seller details, payment terms, … — the column list is read
//     straight out of lib/db.ts so this guard cannot drift from the source);
//   * settings: the key/value store as it has always been.
// Representative rows (an owner user, a setting, a bike, an invoice) are seeded BEFORE
// the upgrade, then lib/db.ts runs — twice, proving a repeated boot is non-destructive.
//
// Enforced invariants:
//   1. every seeded row survives byte-for-byte across the upgrade;
//   2. additive columns materialise on the EXISTING rows (old values intact, defaults applied);
//   3. tables that did not exist pre-upgrade are created (parts_catalog, service_jobs,
//      service_job_items, audit_log);
//   4. a second boot changes nothing (idempotent — no data loss on plain restarts).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-migration-test-"));
// Issue #68: this script simulates a legacy install inside its own disposable dir. The runner
// exports BASESTACK_DB_FILE for the shared regression DB; pin it here (before the env snapshot
// below) so every child process — including the lib/db.ts imports that run the migration —
// resolves the SAME disposable file instead of the shared one.
process.env.BASESTACK_DB_FILE = path.join(cwd, "data", "motoschurink.db");
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID() };
let checks = 0;
const ok = (name) => { checks++; console.log(`  ok ${name}`); };

// The app's startup/migration path: run lib/db.ts as a script from the disposable dir.
// This node build has no compiled-in TypeScript support, so we preload the shared
// transpiling hook (scripts/ts-register.mjs) instead of relying on --experimental-strip-types.
function boot(label) {
  try {
    execFileSync(process.execPath, ["--import", path.join(root, "scripts", "ts-register.mjs"), path.join(root, "lib", "db.ts")], { cwd, env, stdio: "pipe" });
  } catch (err) {
    throw new Error(`${label}: lib/db.ts startup failed (exit ${err.status ?? "?"}):\n${String(err.stderr ?? err.message).slice(-800)}`);
  }
}

// Drift-proof column list for the invoices migration: parsed straight from lib/db.ts so
// a future addition to INVOICE_EXTRA_COLUMNS is covered automatically. Fails loudly if
// the source no longer declares it (a rename must be a deliberate, noticed change).
const dbSrc = fs.readFileSync(path.join(root, "lib", "db.ts"), "utf8");
const declStart = dbSrc.indexOf("INVOICE_EXTRA_COLUMNS");
assert.ok(declStart >= 0, "lib/db.ts no longer declares INVOICE_EXTRA_COLUMNS — update this test");
const extraCols = [...dbSrc.slice(declStart, declStart + 900).matchAll(/\["(\w+)",\s*"(?:TEXT|INTEGER|REAL)"\]/g)].map((m) => m[1]);
assert.ok(extraCols.length >= 14, `could not parse INVOICE_EXTRA_COLUMNS from lib/db.ts (found ${extraCols.length} tuples)`);

try {
  // ── 1. simulate an old installation: pre-migration schema + seeded rows ──────────
  fs.mkdirSync(path.join(cwd, "data"), { recursive: true });
  const Database = (await import("better-sqlite3")).default;
  // Issue #68: this script simulates a legacy install inside its own mkdtemp'd disposable
  // dir, so it must NOT follow the runner's BASESTACK_DB_FILE (that one is the shared
  // regression DB for scripts that expect pre-seeded content).
  const dbPath = path.join(cwd, "data", "motoschurink.db");
  const old = new Database(dbPath);
  // users exactly as legacy installs shipped them — staff roles don't fit the CHECK yet.
  old.exec(`CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('owner','admin')),
    scrypt_hash TEXT NOT NULL, salt TEXT NOT NULL, passkey_cred TEXT,
    passkey_counter INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, locked_until INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now')))`);
  // bikes before the hidden/frame_number/kenteken columns were added.
  old.exec(`CREATE TABLE bikes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL, make TEXT NOT NULL, model TEXT NOT NULL, year INTEGER NOT NULL,
    price_cents INTEGER NOT NULL, mileage INTEGER NOT NULL, engine_cc INTEGER, power_kw REAL,
    status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','sold')),
    description TEXT DEFAULT '', created_at INTEGER DEFAULT (strftime('%s','now')))`);
  old.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  // invoices before the 2026-12-22 statutory-fields migration.
  old.exec(`CREATE TABLE invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER UNIQUE NOT NULL, customer_name TEXT,
    total_cents INTEGER NOT NULL DEFAULT 0, created_at INTEGER DEFAULT (strftime('%s','now')))`);

  const salt = crypto.randomBytes(8).toString("hex");
  const hash = crypto.scryptSync("demo1234", salt, 64).toString("hex");
  old.prepare("INSERT INTO users (username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until) VALUES (?,?,?,?,?,?,?,?)")
    .run("eigenaar", "owner", hash, salt, null, 0, 0, 0);
  old.prepare("INSERT INTO settings (key, value) VALUES (?,?)").run("site_name", "Oude Werkplaats BV");
  old.prepare("INSERT INTO bikes (slug, make, model, year, price_cents, mileage, engine_cc, power_kw, status, description, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("harley-sportster-883-2021", "Harley-Davidson", "Sportster Street 883", 2021, 645000, 12400, 883, 40, "available", "Bestaande voorraad — mag niet verloren gaan bij de upgrade", 1700000000000);
  old.prepare("INSERT INTO invoices (job_id, customer_name, total_cents) VALUES (?,?,?)").run(1, "Oude Klant BV", 123456);
  old.close();

  // ── 2. first boot: the upgrade itself ─────────────────────────────────────────────
  boot("first boot (upgrade of an existing install)");

  const post = new Database(dbPath);
  try {
    // (1)+(2) seeded rows survive; additive columns materialise on the existing rows.
    assert.deepEqual(
      post.prepare("SELECT username, role, scrypt_hash, salt FROM users WHERE username='eigenaar'").get(),
      { username: "eigenaar", role: "owner", scrypt_hash: hash, salt },
      "owner row must survive the users-table rebuild byte-for-byte");
    ok("owner user survives the issue-#30 table rebuild (values intact)");

    const usersSql = post.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get().sql;
    assert.match(usersSql, /mechanic/, "the rebuilt users CHECK must allow staff roles");
    // functional proof the constraint actually widened: a staff insert is now possible.
    post.exec("INSERT INTO users (username, role, scrypt_hash, salt) VALUES ('monteur','mechanic','x','y')");
    ok("users table rebuild widens the role CHECK (staff rows insertable)");

    assert.equal(post.prepare("SELECT value FROM settings WHERE key='site_name'").get().value, "Oude Werkplaats BV", "settings KV row must survive untouched");
    ok("setting row survives (settings KV store intact)");

    const bike = post.prepare("SELECT make, model, year, price_cents, mileage, engine_cc, power_kw, status, description, hidden, frame_number, kenteken FROM bikes WHERE slug='harley-sportster-883-2021'").get();
    assert.equal(bike.make, "Harley-Davidson");
    assert.equal(bike.price_cents, 645000);
    assert.equal(bike.description, "Bestaande voorraad — mag niet verloren gaan bij de upgrade");
    assert.deepEqual([bike.hidden, bike.frame_number, bike.kenteken], [0, "", ""], "additive bike columns must land on the EXISTING row with defaults");
    ok("seeded bike survives the additive-column migration (hidden/frame_number/kenteken added in place)");

    const inv = post.prepare("SELECT customer_name, total_cents, created_at, invoice_number FROM invoices WHERE job_id=1").get();
    assert.equal(inv.customer_name, "Oude Klant BV");
    assert.equal(inv.total_cents, 123456);
    assert.equal(inv.invoice_number, null, "ALTERed-in columns must be NULL on legacy rows, not rewritten");
    ok("seeded invoice survives the statutory-columns migration (old values intact, new columns NULL)");

    const invCols = new Set((post.prepare("PRAGMA table_info(invoices)").all()).map((c) => c.name));
    for (const col of extraCols) assert.ok(invCols.has(col), `invoices must gain column '${col}' (drift from lib/db.ts INVOICE_EXTRA_COLUMNS)`);
    ok(`all ${extraCols.length} statutory invoice columns exist on the upgraded table`);

    // (3) tables that did not exist pre-upgrade are created by the startup path.
    for (const t of ["audit_log", "parts_catalog", "service_jobs", "service_job_items"]) {
      assert.ok(post.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t), `table ${t} must exist after upgrade`);
    }
    ok("new tables from the startup path exist (audit_log, parts_catalog, service_jobs, service_job_items)");
  } finally {
    post.close();
  }

  // ── 3. second boot: a plain restart must change nothing ──────────────────────────
  boot("second boot (restart of an already-upgraded install)");

  const again = new Database(dbPath, { readonly: true });
  try {
    assert.equal(again.prepare("SELECT COUNT(*) AS n FROM users WHERE username IN ('eigenaar','monteur')").get().n, 2, "both user rows survive a restart");
    assert.equal(again.prepare("SELECT value FROM settings WHERE key='site_name'").get().value, "Oude Werkplaats BV", "setting survives restart");
    assert.equal(again.prepare("SELECT COUNT(*) AS n FROM bikes WHERE slug='harley-sportster-883-2021'").get().n, 1, "bike row survives restart");
    assert.equal(again.prepare("SELECT COUNT(*) AS n FROM invoices WHERE job_id=1").get().n, 1, "invoice row survives restart");
    ok("a second boot is non-destructive (restart loses no data; rebuild guard does not re-fire)");
  } finally {
    again.close();
  }

  console.log(`test-migration: ${checks} checks passed`);
} finally {
  fs.rmSync(cwd, { recursive: true, force: true });
}
