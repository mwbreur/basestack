/**
 * Sets a login password from the command line: first-time setup after seeding, and
 * the forgotten-password recovery path. Signed-in users can also change their own
 * password in Admin → Passkeys (issue #130); this CLI stays for recovery.
 * Usage: node scripts/setpassword.mjs <username> <new-password>
 * Uses the exact same scrypt parameters as scripts/seed.mjs. Existing sessions for
 * the account are invalidated (session_version bump, issue #130), so a reset after
 * a suspected leak also signs out whoever held the old password/session.
 */
import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [username, password] = process.argv.slice(2);
if (!username || !password) {
  console.error("usage: node scripts/setpassword.mjs <username> <new-password>");
  process.exit(1);
}

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(path.join(root, "data"), { recursive: true });
const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(root, "data", "motoschurink.db")));
db.pragma("journal_mode = WAL");

const row = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
if (!row) {
  console.error(`no user '${username}' — run 'npm run seed' first (it creates the owner account).`);
  process.exit(1);
}

const salt = crypto.randomBytes(16).toString("hex");
const hash = crypto.scryptSync(password, salt, 64).toString("hex");
// session_version exists once the app has booted on issue-#130 code; guard so the
// CLI still works against a database that has only been seeded, never booted.
const hasSessionVersion = db.prepare("PRAGMA table_info(users)").all().some((c) => c.name === "session_version");
db.prepare(
  "UPDATE users SET scrypt_hash = ?, salt = ?, failed = 0, locked_until = 0" +
  (hasSessionVersion ? ", session_version = COALESCE(session_version, 0) + 1" : "") +
  " WHERE id = ?",
).run(hash, salt, row.id);
console.log(`password reset for '${username}' — existing sessions are signed out; log in with the new password at /admin/login`);