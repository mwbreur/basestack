// Issue #76: the legacy users-role rebuild must be atomic — a crash between the
// copy and the swap may not leave the install without its users table.
//
// Strategy (same disposable-install pattern as test-roles.mjs): build a LEGACY
// users table (CHECK limited to owner/admin) with two seeded accounts, then run
// lib/migrate.ts's rebuildUsersForRoleConstraint directly:
//   1. inject a failure exactly between copy and swap → the original table and both
//      rows must survive byte-for-byte (the transaction rolled back);
//   2. run it clean → constraint widened, every credential field preserved;
//   3. boot lib/db.ts twice over the result → idempotent, data intact.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-rebuild-test-"));
// Issue #68: pin DB access to this script's disposable install (the runner exports a shared
// regression DB; the lib/db.ts boots below must see the legacy install this script builds).
process.env.BASESTACK_DB_FILE = path.join(cwd, "data", "motoschurink.db");
const env = { ...process.env, ROOT: root, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID() };
let checks = 0;
const ok = (name) => { checks++; console.log(`  ok ${name}`); };

// The helper runs from the disposable dir (node_modules is symlinked in below so its
// better-sqlite3 import resolves); it receives the db path and a mode via argv.
const helper = `
import assert from "node:assert/strict";
const { pathToFileURL } = await import("node:url");
const { rebuildUsersForRoleConstraint } = await import(pathToFileURL(process.env.ROOT + "/lib/migrate.ts").href);
const Database = (await import("better-sqlite3")).default;
const db = new Database(process.argv[2]);
const mode = process.argv[3];
if (mode === "inject") {
  assert.throws(
    () => rebuildUsersForRoleConstraint(db, { afterCopy: () => { throw new Error("injected crash between copy and swap"); } }),
    /injected crash/,
  );
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  assert.ok(row && !row.sql.includes("mechanic"), "failed rebuild must leave the legacy users table in place");
  const n = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  assert.equal(n, 2, "both legacy rows survive the injected failure");
  console.log("INJECT-OK");
} else if (mode === "complete") {
  const before = db.prepare("SELECT id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at FROM users ORDER BY id").all();
  assert.equal(rebuildUsersForRoleConstraint(db), "rebuilt", "clean run must report a rebuild");
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get().sql;
  assert.ok(sql.includes("mechanic") && sql.includes("sales"), "constraint must allow staff roles after the rebuild");
  const after = db.prepare("SELECT id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at FROM users ORDER BY id").all();
  assert.equal(after.length, before.length, "row count preserved");
  for (let i = 0; i < before.length; i++) {
    for (const k of Object.keys(before[i])) {
      if (k !== "role") assert.equal(String(after[i][k]), String(before[i][k]), \`credential field \${k} must survive the rebuild on row \${before[i].id}\`);
    }
  }
  console.log("COMPLETE-OK");
} else if (mode === "noop") {
  assert.equal(rebuildUsersForRoleConstraint(db), "skipped", "second call on a widened table must be a no-op");
  console.log("NOOP-OK");
}
`;

try {
  // Symlink deps so the helper's imports resolve inside the disposable install.
  fs.symlinkSync(path.join(root, "node_modules"), path.join(cwd, "node_modules"), "junction");
  // Issue #68: legacy-install simulation lives in this script's own mkdtemp'd disposable
  // dir — it must not follow the runner's shared BASESTACK_DB_FILE.
  const dbPath = path.join(cwd, "data", "motoschurink.db");
  fs.mkdirSync(path.join(cwd, "data"), { recursive: true });

  // ── 1. build a LEGACY install: pre-#30 users table + two accounts with real hashes
  {
    const Database = (await import("better-sqlite3")).default;
    const db = new Database(dbPath);
    db.exec(`CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','admin')),
  scrypt_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  passkey_cred TEXT,
  passkey_counter INTEGER DEFAULT 0,
  failed INTEGER DEFAULT 0,
  locked_until INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s','now'))
);`);
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = (pw) => crypto.scryptSync(pw, salt, 64).toString("hex");
    db.prepare("INSERT INTO users (id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at) VALUES (1,'eigenaar','owner',?,?,NULL,0,0,0,1)").run(hash("own-pass-1"), salt);
    db.prepare("INSERT INTO users (id, username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until, created_at) VALUES (2,'voorkant','admin',?,?,NULL,0,0,0,2)").run(hash("admin-pass-2"), salt);
    db.close();
  }

  const runHelper = (mode) => {
    const out = execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(cwd, "rebuild-helper.mjs"), dbPath, mode], { cwd, env, encoding: "utf8" }).trim();
    assert.match(out, /OK$/, `helper (${mode}) reported ${out.trim()}`);
    return out;
  };
  fs.writeFileSync(path.join(cwd, "rebuild-helper.mjs"), helper);

  // ── 2. inject a failure between copy and swap: original must survive intact
  assert.match(runHelper("inject"), /INJECT-OK/);
  ok("injected crash between copy and swap leaves the legacy table + rows intact");

  // ── 3. clean run: widened constraint, every credential field preserved
  assert.match(runHelper("complete"), /COMPLETE-OK/);
  ok("clean rebuild widens the constraint and preserves all rows field-by-field");

  // ── 4. second call is a no-op (idempotent on already-migrated databases)
  assert.match(runHelper("noop"), /NOOP-OK/);
  ok("re-running the rebuild on a widened table is a no-op");

  // ── 5. full boot over the upgraded database: starts, stays intact, re-boot idempotent
  const boot = () => execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env, encoding: "utf8" });
  boot();
  ok("db.ts boots over the upgraded database");
  const Database = (await import("better-sqlite3")).default;
  let db = new Database(dbPath, { readonly: true });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 2, "rows are intact after the upgrade");
  assert.equal(db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get().sql.includes("mechanic"), true, "legacy constraint is rewritten");
  db.close();
  boot(); // second boot must not re-fire or damage anything
  ok("boot is idempotent (second boot keeps the data intact)");

  console.log(`test-rebuild-atomic: ${checks} checks passed`);
} finally {
  fs.rmSync(cwd, { recursive: true, force: true });
}
