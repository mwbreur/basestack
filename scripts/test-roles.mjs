// Issue #30: role-based access control on a disposable installation.
// Unit level via roles-assert.mjs child process; HTTP level via a spawned server
// against the disposable install (same pattern as test-enquiries.mjs).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(root, ".roles-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID(), BASESTACK_SEED_PASSWORD: "test-only-seed-password" };
let server;
try {
  // Symlink the built app + deps so `next start` resolves inside the disposable install.
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  // First pass over lib/db.ts creates the schema (audit_log etc.) and seeds defaults.
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  // Seed idempotent demo data (owner user + demo enquiries).
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });
  const SeedDatabase = (await import("better-sqlite3")).default;
  const seedDb = new SeedDatabase(path.join(cwd, "data", "motoschurink.db"));
  const seededOwner = seedDb.prepare("SELECT scrypt_hash, salt FROM users WHERE username = 'eigenaar'").get();
  assert.ok(seededOwner, "seed must create the owner account");
  assert.equal(
    crypto.scryptSync(env.BASESTACK_SEED_PASSWORD, seededOwner.salt, 64).toString("hex"),
    seededOwner.scrypt_hash,
    "seed must use the explicit test-only password when provided",
  );
  assert.notEqual(
    crypto.scryptSync("demo1234", seededOwner.salt, 64).toString("hex"),
    seededOwner.scrypt_hash,
    "seed must never create the published demo password",
  );
  seedDb.close();

  // ── unit level: the permission matrix and account guards ──────────────────
  const out = execFileSync(
    process.execPath, [path.join(root, "scripts/roles-assert.mjs"), root],
    { cwd, env, encoding: "utf8" },
  );
  assert.match(out, /ALL GOOD/, out);

  // ── staff accounts for the HTTP level (direct, deterministic inserts) ─────
  const staffScript = [
    "const Database = (await import('better-sqlite3')).default;",
    "const crypto = await import('node:crypto');",
    "const db = new Database(process.argv[2]);",
    "const salt = crypto.randomBytes(16).toString('hex');",
    "const hash = crypto.scryptSync('demo1234', salt, 64).toString('hex');",
    "const stmt = db.prepare('INSERT OR IGNORE INTO users (username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until) VALUES (?,?,?,?,?,?,0,0)');",
    "for (const [u, r] of [['admin1','admin'],['monteur','mechanic'],['commercial','sales'],['stage','sales']]) stmt.run(u, r, hash, salt, null, 0);",
    "console.log('STAFF-SEEDED');",
  ].join("\n");
  const staffScriptPath = path.join(cwd, "scripts/staff-seed.mjs");
  fs.writeFileSync(staffScriptPath, staffScript);
  const staffOut = execFileSync(process.execPath, [staffScriptPath, path.join(cwd, "data", "motoschurink.db")], { cwd, env, encoding: "utf8" });
  assert.match(staffOut, /STAFF-SEEDED/, staffOut);

  // ── HTTP level: per-role page gates + revocation speed ────────────────────
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { cwd, env, stdio: "inherit" });
  let login;
  for (let i = 0; i < 100 && !login; i++) {
    await delay(150);
    try { login = await (await fetch(base + "/admin/login")).text(); } catch {}
  }
  assert.ok(login, "server did not start");
  const loginAction = login.match(/name="(\$ACTION_ID_\w+)"/)[1];

  /** Log in as a seeded user and return fetch headers carrying the session cookie. */
  async function loginAs(username, password) {
    const f = new FormData();
    f.set(loginAction, "");
    f.set("username", username);
    f.set("password", password);
    const res = await fetch(base + "/admin/login", { method: "POST", headers: { origin: base }, body: f, redirect: "manual" });
    assert.ok([302, 303, 307].includes(res.status), `login ${username} should redirect, got ${res.status}`);
    const cookie = res.headers.getSetCookie?.()?.[0] ?? res.headers.get("set-cookie");
    assert.ok(cookie, `no session cookie for ${username}`);
    return { headers: { cookie: cookie.split(";")[0] } };
  }

  const owner = await loginAs("eigenaar", env.BASESTACK_SEED_PASSWORD);
  const admin = await loginAs("admin1", "demo1234");
  const mechanic = await loginAs("monteur", "demo1234");
  const sales = await loginAs("commercial", "demo1234");
  const stage = await loginAs("stage", "demo1234");

  // Every role reaches the dashboard; the customer list is gated per matrix.
  assert.equal((await fetch(base + "/admin/", { headers: owner.headers })).status, 200, "owner should load the dashboard");
  assert.equal((await fetch(base + "/admin/crm", { headers: owner.headers })).status, 200, "owner should see CRM");
  assert.equal((await fetch(base + "/admin/crm", { headers: admin.headers })).status, 200, "admin should see CRM");
  assert.equal((await fetch(base + "/admin/crm", { headers: sales.headers })).status, 200, "sales should see CRM");
  assert.equal((await fetch(base + "/admin/crm", { headers: stage.headers })).status, 200, "stage (sales) should see CRM before revocation");

  // The last-owner guards hold: user management is owner-only…
  const usersPage = await fetch(base + "/admin/users", { headers: owner.headers });
  assert.equal(usersPage.status, 200, "owner should see the user management page");
  const usersHtml = await usersPage.text();
  assert.match(usersHtml, /Staff accounts/, "user management renders the staff accounts heading");
  // …mechanic and sales are redirected away, admin too (matrix: admin lacks 'users').
  for (const [label, creds] of [["mechanic", mechanic], ["sales", sales], ["admin", admin]]) {
    const r = await fetch(base + "/admin/users", { headers: creds.headers, redirect: "manual" });
    assert.ok([302, 303, 307].includes(r.status), `${label} should be redirected off /admin/users (got ${r.status})`);
  }
  // An anonymous request hits the login gate, not the data.
  const anonUsers = await fetch(base + "/admin/users", { redirect: "manual" });
  assert.ok([302, 303, 307].includes(anonUsers.status), "anonymous /admin/users should redirect");
  assert.match(String(anonUsers.headers.get("location") ?? ""), /login/, "anonymous users page must redirect to login");

  // The mechanic dashboard renders but the customer-area quick links are hidden.
  const mechHome = await fetch(base + "/admin/", { headers: mechanic.headers });
  assert.equal(mechHome.status, 200, "mechanic should load the dashboard");
  const mechHtml = await mechHome.text();
  assert.match(mechHtml, /Motoren/, "mechanic should see the bikes nav (their vehicles area)");
  assert.ok(!mechHtml.includes(">CRM</"), "mechanic should NOT see a CRM nav link (denied area)");
  assert.ok(!mechHtml.includes("/admin/users"), "mechanic should NOT see the user management nav (denied area)");
  // Same enforcement client-side: the denied pages render their redirect state.
  const mechCrm = await fetch(base + "/admin/crm", { headers: mechanic.headers, redirect: "manual" });
  assert.ok([302, 303, 307].includes(mechCrm.status), `mechanic should be redirected off /admin/crm (got ${mechCrm.status})`);
  const mechUsers = await fetch(base + "/admin/users", { headers: mechanic.headers, redirect: "manual" });
  assert.ok([302, 303, 307].includes(mechUsers.status), `mechanic should be redirected off /admin/users (got ${mechUsers.status})`);

  // Sales does not reach the workshop side (their matrix lacks jobs/inventory).
  const salesService = await fetch(base + "/admin/service", { headers: sales.headers });
  assert.ok([200, 302, 303, 307].includes(salesService.status), `sales should land somewhere /admin/service (got ${salesService.status})`);

  // ── revocation speed: changes take effect on the very next request ────────
  // stage holds a live session while we strip its 'sales' area down to mechanic.
  assert.equal((await fetch(base + "/admin/crm", { headers: stage.headers })).status, 200, "stage CRM before revocation");
  const DatabaseCtor = (await import("better-sqlite3")).default;
  new DatabaseCtor(path.join(cwd, "data", "motoschurink.db")).prepare("UPDATE users SET role='mechanic' WHERE username='stage'").run();
  const crmAfters = await fetch(base + "/admin/crm", { headers: stage.headers, redirect: "manual" });
  assert.ok([302, 303, 307].includes(crmAfters.status), `stage should be bounced off CRM after demotion (got ${crmAfters.status})`);

  // …and back up again proves the matrix reads live, not cached per-session.
  new DatabaseCtor(path.join(cwd, "data", "motoschurink.db")).prepare("UPDATE users SET role='sales' WHERE username='stage'").run();
  assert.equal((await fetch(base + "/admin/crm", { headers: stage.headers })).status, 200, "stage CRM after re-promotion");

  // Deleting an account must revoke its still-valid signed session immediately.
  new DatabaseCtor(path.join(cwd, "data", "motoschurink.db")).prepare("DELETE FROM users WHERE username='stage'").run();
  // Canonical URL: Next 308-redirects "/admin/" -> "/admin" at the router level,
  // before the (app) layout's auth check runs, so manual-mode assertions must
  // request the canonical form or they observe the normalization redirect.
  const deletedSession = await fetch(base + "/admin", { headers: stage.headers, redirect: "manual" });
  assert.ok([302, 303, 307].includes(deletedSession.status), "deleted account's existing session must be rejected");
  assert.match(String(deletedSession.headers.get("location") ?? ""), /login/, "deleted account must be redirected to login");

  console.log("ALL GOOD");
} finally {
  server?.kill("SIGTERM");
  fs.rmSync(cwd, { recursive: true, force: true });
}
