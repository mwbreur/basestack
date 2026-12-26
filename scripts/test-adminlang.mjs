// Issue #41: per-admin back-office language on a disposable installation.
// Unit level via adminlang-assert.mjs child process; HTTP level via a spawned server.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-adminlang-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID(), BASESTACK_SEED_PASSWORD: "demo1234" };
let server;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });
  // A second admin account for the isolation check (direct insert, same pattern as test-roles).
  const Database = (await import("better-sqlite3")).default;
  const crypto2 = await import("node:crypto");
  {
    const salt = crypto2.randomBytes(16).toString("hex");
    const hash = crypto2.scryptSync("demo1234", salt, 64).toString("hex");
    new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data", "motoschurink.db")))
      .prepare("INSERT OR IGNORE INTO users (username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until) VALUES (?,?,?,?,?,?,0,0)")
      .run("admin1", "admin", hash, salt, null, 0);
  }

  // ── unit level ────────────────────────────────────────────────────────────
  const out = execFileSync(
    process.execPath, [path.join(root, "scripts/adminlang-assert.mjs"), root],
    { cwd, env, encoding: "utf8" },
  );
  assert.match(out, /ALL GOOD/, out);

  // ── HTTP level ────────────────────────────────────────────────────────────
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

  /** Extract the hidden input that carries a server-action ID near a marker in rendered HTML. */
  function extractActionId(html, marker) {
    const i = html.indexOf(marker);
    assert.ok(i >= 0, `mark ${marker} not found in HTML`);
    const win = html.slice(Math.max(0, i - 600), i + 600);
    const m = win.match(/name="(\$ACTION_ID_\w+)"/);
    assert.ok(m, `no $ACTION_ID near ${marker}`);
    return m[1];
  }

  const owner = await loginAs("eigenaar", "demo1234");

  // The owner starts in Dutch (the seeded default).
  const nlStart = await (await fetch(base + "/admin/", { headers: owner.headers })).text();
  assert.match(nlStart, /Gebruikers/, "owner sees Dutch nav by default");
  assert.match(nlStart, /Uitloggen/, "Dutch logout button renders");
  // Issue #62: mobile shell labels must follow the language too (were hard-coded NL).
  assert.ok(nlStart.includes(">Meer<"), "Dutch mobile overflow label renders");

  // Find and flip the language selector form (action id → POST with lang=en).
  const usersPage = await (await fetch(base + "/admin/users", { headers: owner.headers })).text();
  const langAction = extractActionId(usersPage, 'name="lang"');
  const submitLang = async (value) => {
    const f = new FormData();
    f.set(langAction, "");
    f.set("lang", value);
    const res = await fetch(base + "/admin/users", { method: "POST", headers: owner.headers, body: f, redirect: "manual" });
    assert.ok([302, 303, 307].includes(res.status), `lang POST should redirect, got ${res.status}`);
  };

  await submitLang("en");
  const afterEn = await (await fetch(base + "/admin/", { headers: owner.headers })).text();
  assert.match(afterEn, /Users/, "English nav label renders after switching");
  assert.ok(!afterEn.includes("Gebruikers"), "Dutch label no longer renders");
  assert.match(afterEn, /Log out/, "English logout renders");
  assert.ok(!afterEn.includes(">Meer<"), "hard-coded Dutch mobile overflow label no longer renders in English mode");
  assert.match(afterEn, />More</, "English mobile overflow label renders");

  // Preference is per account — a second admin keeps their own Dutch session.
  const admin2 = await loginAs("admin1", "demo1234");
  const admin2Html = await (await fetch(base + "/admin/", { headers: admin2.headers })).text();
  // role=admin has no users nav — check a label both roles see instead.
  assert.match(admin2Html, /Motoren/, "second admin stays Dutch (nav renders in Dutch)");
  assert.ok(!admin2Html.includes("Bikes"), "second admin does not inherit the owner's English preference");

  // Preference persists across a fresh login session!
  const ownerRecheck = await loginAs("eigenaar", "demo1234");
  const recheck = await (await fetch(base + "/admin/", { headers: ownerRecheck.headers })).text();
  assert.match(recheck, /Users/, "English preference persists across new sessions");

  // A garbage value leaves the default in place (fallback, not a crash).
  await submitLang("de");
  const afterGarbage = await (await fetch(base + "/admin/", { headers: ownerRecheck.headers })).text();
  assert.match(afterGarbage, /Gebruikers/, "garbage language flips back to Dutch");

  // The public site is unaffected by the admin language change.
  const publicSite = await (await fetch(base + "/", { redirect: "manual" })).text();
  assert.ok(publicSite.length > 0, "public site renders");
  const loginPage = await (await fetch(base + "/admin/login")).text();
  assert.ok(loginPage.includes("$ACTION_ID"), "admin login page still renders the action harness");

  console.log("ALL GOOD");
} finally {
  server?.kill("SIGTERM");
  fs.rmSync(cwd, { recursive: true, force: true });
}
