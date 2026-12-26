#!/usr/bin/env node
/**
 * Regression check for issue #8 — exactly one strike per failed login submission.
 *
 * Usage (from the repo root, with the app running):
 *   npm run seed && PORT=3001 setsid nohup npm start &   # or any BASE below
 *   node scripts/test-login-failures.mjs [attempts]     # default 5 = lockout threshold
 *
 * Simulates a no-JS form POST (multipart/form-data with the $ACTION_ID_ field,
 * exactly like a browser without JavaScript) and asserts:
 *   1. `failed` increments by exactly 1 per failed submission (was 2 before the fix),
 *   2. at the configured threshold (5) the account is locked for 15 minutes,
 *   3. the next attempt is refused with the lockout message instead of a password check.
 * The user's pre-existing failure state is restored afterwards, so running this
 * against a live deployment leaves no trace.
 */
import Database from "better-sqlite3";
import path from "node:path";

const BASE = process.env.BASE ?? "http://localhost:3001/unsloth/basestack";
const USER = process.env.TEST_USER ?? "eigenaar"; // seeded demo owner (scripts/seed.mjs)
const N = Number(process.argv[2] ?? 5); // strike count to test; >=5 exercises the lockout

const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(process.cwd(), "data", "motoschurink.db")));
const readState = () => db.prepare("SELECT failed, locked_until FROM users WHERE username = ?").get(USER);

// 1. Discover the server-action id from the rendered login page (no-JS progressive enhancement).
const html = await (await fetch(`${BASE}/admin/login`)).text();
const m = html.match(/name="\$ACTION_ID_([a-f0-9]+)"/);
if (!m) { console.error("FAIL: could not find $ACTION_ID_ field on the login page — is the app running at " + BASE + "?"); process.exit(1); }
const actionField = "$ACTION_ID_" + m[1];

const before = readState();
if (!before) { console.error(`FAIL: user '${USER}' not found — run npm run seed first`); process.exit(1); }

// Baseline independence (lesson 2026-12-26): other suite scripts POST failed logins against the
// shared DB, so a polluted baseline (failed=1) made delta≠N even when per-strike counting was
// correct — red three times inside run-regressions before this existed. Zero the counters first and
// measure the delta AGAINST THE FORCED ZERO; `before` is kept only for the step-4 restore.
db.prepare("UPDATE users SET failed = 0, locked_until = 0 WHERE username = ?").run(USER);

// 2. Submit N wrong-password logins exactly like a no-JS browser form POST.
for (let i = 1; i <= N; i++) {
  const fd = new FormData();
  fd.append("username", USER);
  fd.append("password", "WRONG" + i);
  fd.append(actionField, ""); // empty value, name encodes the action id — same as the rendered hidden input
  const res = await fetch(`${BASE}/admin/login`, { method: "POST", body: fd, redirect: "manual" });
  if (res.status !== 303) console.error(`note: attempt ${i} returned http ${res.status} (expected 303)`);
}

// 3. Assert one strike per attempt and the lockout threshold behaviour.
const after = readState();
const delta = after.failed - 0; // baseline was forced to zero above, not `before.failed`
let ok = true;
if (delta !== N) { console.error(`FAIL: ${N} failed attempts changed 'failed' by ${delta}, expected exactly ${N} (double-counting regression?)`); ok = false; }
if (N >= 5) {
  const locked = after.locked_until > Date.now();
  if (!locked) { console.error(`FAIL: after ${N} strikes the account is not locked (locked_until=${after.locked_until})`); ok = false; }
  else {
    // Lockout must be enforced before any password check: one more attempt is refused by checkRateLimit.
    const fd = new FormData();
    fd.append("username", USER); fd.append("password", "WRONG-ONE-MORE"); fd.append(actionField, "");
    const res = await fetch(`${BASE}/admin/login`, { method: "POST", body: fd, redirect: "manual" });
    const loc = res.headers.get("location") ?? "";
    if (!decodeURIComponent(loc).includes("vergrendeld")) { console.error(`FAIL: locked account still allowed an attempt (redirect=${loc || "none"})`); ok = false; }
  }
}

// 4. Restore the pre-test state so repeated runs don't accumulate strikes.
db.prepare("UPDATE users SET failed = ?, locked_until = ? WHERE username = ?").run(before.failed, before.locked_until, USER);

console.log((ok ? "PASS" : "FAIL") + `: ${N} wrong-password submissions for '${USER}' → failed 0→${after.failed}, locked_until=${after.locked_until > Date.now() ? "set (locked)" : "not set"}`);
process.exit(ok ? 0 : 1);
