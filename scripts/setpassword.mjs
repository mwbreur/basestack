/**
 * Sets the owner login password after seeding (there is no in-UI password change).
 * Usage: node scripts/setpassword.mjs <username> <new-password>
 * Uses the exact same scrypt parameters as scripts/seed.mjs, so sessions/cookies keep working.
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
db.prepare("UPDATE users SET scrypt_hash = ?, salt = ?, failed = 0, locked_until = 0 WHERE id = ?")
  .run(hash, salt, row.id);
console.log(`password reset for '${username}' — log in with the new password at /admin/login`);