#!/usr/bin/env node
/**
 * Regression check for issue #130 — in-admin password change.
 *
 * Runs against the shared regression server (BASE, seeded by run-regressions.mjs)
 * with a throwaway account created directly in the throwaway DB and deleted
 * afterwards, so the seeded owner and other suites are untouched. Asserts:
 *   1. wrong current password is rejected and counts exactly one login strike,
 *   2. a too-short / unchanged new password is rejected after re-authentication,
 *   3. a correct change rotates the hash, bumps session_version, and keeps the
 *      current device signed in (fresh cookie) while the pre-change cookie —
 *      and a second pre-change session — are rejected,
 *   4. the old password no longer logs in, the new one does,
 *   5. an existing passkey credential row is left untouched by the change.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import Database from "better-sqlite3";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const USER = "pwchange-test";
const OLD = "old-password-130";
const NEW = "new-password-130";
const PASSKEY = JSON.stringify({ id: "test-cred", publicKey: "dGVzdA", counter: 3 });

const db = new Database(process.env.BASESTACK_DB_FILE ?? path.join(process.cwd(), "data", "motoschurink.db"));
const row = () => db.prepare(
  "SELECT scrypt_hash, salt, failed, locked_until, session_version, passkey_cred FROM users WHERE username = ?",
).get(USER);

// Throwaway account (admin role: own-account password change must not need owner).
db.prepare("DELETE FROM users WHERE username = ?").run(USER);
{
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(OLD, salt, 64).toString("hex");
  db.prepare(
    "INSERT INTO users (username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until) VALUES (?,?,?,?,?,3,0,0)",
  ).run(USER, "admin", hash, salt, PASSKEY);
}

async function actionId(url, cookie) {
  const res = await fetch(url, { headers: cookie ? { cookie } : {} });
  assert.equal(res.status, 200, `GET ${url} should render (got ${res.status})`);
  const html = await res.text();
  const ids = [...html.matchAll(/name="(\$ACTION_ID_[a-f0-9]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length > 0, `no server-action field on ${url}`);
  return { html, ids };
}

async function postForm(url, fields, cookie) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const res = await fetch(url, {
    method: "POST",
    headers: { origin: BASE, ...(cookie ? { cookie } : {}) },
    body: fd,
    redirect: "manual",
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const session = setCookie.map((c) => c.split(";")[0]).find((c) => c.startsWith("ms_session="));
  return { status: res.status, location: res.headers.get("location") ?? "", session };
}

async function login(password) {
  const { ids } = await actionId(`${BASE}/admin/login`);
  return postForm(`${BASE}/admin/login`, { [ids[0]]: "", username: USER, password });
}

try {
  // Two independent pre-change sessions.
  const first = await login(OLD);
  assert.ok(first.session, "first login should set a session cookie");
  const second = await login(OLD);
  assert.ok(second.session, "second login should set a session cookie");

  // The passkeys page renders several forms (logout, language, password change);
  // pick the action id inside the <form> that contains the current_password field
  // rather than probing actions, which could trigger logout/language side effects.
  const page = await actionId(`${BASE}/admin/passkeys`, first.session);
  const formBlock = page.html.split("<form").find((b) => b.includes('name="current_password"'));
  assert.ok(formBlock, "password-change form should render on /admin/passkeys");
  const changeAction = formBlock.match(/name="(\$ACTION_ID_[a-f0-9]+)"/)?.[1];
  assert.ok(changeAction, "could not identify the change-password server action");

  // Wrong current password: rejected with an error, hash untouched, one strike.
  const wrong = await postForm(`${BASE}/admin/passkeys`, {
    [changeAction]: "", current_password: "WRONG-current", new_password: NEW, confirm_password: NEW,
  }, first.session);
  assert.match(decodeURIComponent(wrong.location), /error=/, "wrong current password should be rejected");
  assert.equal(row().failed, 1, "wrong current password must count exactly one strike");
  const hashBefore = row().scrypt_hash;
  const versionBefore = row().session_version ?? 0;

  // Too-short new password: rejected, hash untouched (re-auth clears the strike).
  const short = await postForm(`${BASE}/admin/passkeys`, {
    [changeAction]: "", current_password: OLD, new_password: "short", confirm_password: "short",
  }, first.session);
  assert.match(decodeURIComponent(short.location), /error=/, "short password should be rejected");
  assert.equal(row().scrypt_hash, hashBefore, "short password must not rotate the hash");

  // Unchanged password: rejected too.
  const same = await postForm(`${BASE}/admin/passkeys`, {
    [changeAction]: "", current_password: OLD, new_password: OLD, confirm_password: OLD,
  }, first.session);
  assert.match(decodeURIComponent(same.location), /error=/, "unchanged password should be rejected");
  assert.equal(row().scrypt_hash, hashBefore, "unchanged password must not rotate the hash");

  // Correct change.
  const changed = await postForm(`${BASE}/admin/passkeys`, {
    [changeAction]: "", current_password: OLD, new_password: NEW, confirm_password: NEW,
  }, first.session);
  assert.match(decodeURIComponent(changed.location), /password=changed/, "change should confirm success");
  assert.ok(changed.session, "current device must be re-issued a session cookie");
  assert.notEqual(row().scrypt_hash, hashBefore, "hash must rotate on change");
  assert.equal(row().session_version, versionBefore + 1, "session_version must bump exactly once");
  assert.equal(row().failed, 0, "failure counters clear on success");
  assert.equal(row().passkey_cred, PASSKEY, "passkey credential must be untouched");

  // Current device (fresh cookie) still works; both pre-change cookies are dead.
  const fresh = await fetch(`${BASE}/admin/passkeys`, { headers: { cookie: changed.session }, redirect: "manual" });
  assert.equal(fresh.status, 200, "re-issued session should stay signed in");
  for (const [label, cookie] of [["first", first.session], ["second", second.session]]) {
    const stale = await fetch(`${BASE}/admin/passkeys`, { headers: { cookie }, redirect: "manual" });
    assert.ok([302, 303, 307].includes(stale.status), `${label} pre-change session must be signed out (got ${stale.status})`);
    assert.match(stale.headers.get("location") ?? "", /login/, `${label} stale session must redirect to login`);
  }

  // Old password rejected, new password accepted.
  const oldLogin = await login(OLD);
  assert.match(decodeURIComponent(oldLogin.location), /error=/, "old password must no longer log in");
  const newLogin = await login(NEW);
  assert.ok(newLogin.session, "new password should log in");
  assert.doesNotMatch(decodeURIComponent(newLogin.location), /error=/, "new password login must not error");

  console.log("PASS: in-admin password change re-authenticates, rotates, invalidates other sessions, keeps passkey");
} finally {
  db.prepare("DELETE FROM users WHERE username = ?").run(USER);
  db.close();
}
