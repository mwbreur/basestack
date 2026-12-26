// Issue #26: service-package CRUD + public visibility on a disposable installation.
// Mirrors test-categories.mjs (unit level) and test-invoice-snapshot.mjs (HTTP gate level).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import Database from "better-sqlite3";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-packages-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID(), BASESTACK_SEED_PASSWORD: "demo1234" };
let server;
try {
  // .next/public/node_modules symlinks so next start finds its build and deps resolve inside the disposable install.
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  // First pass over lib/db.ts creates the schema (CREATE TABLE IF NOT EXISTS ...) and seeds defaults.
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });

  // ── unit level: helper semantics on a fresh database ──────────────────────
  const out = execFileSync(
    process.execPath, [path.join(root, "scripts/packages-assert.mjs"), root],
    { cwd, env, encoding: "utf8" },
  );
  assert.match(out, /ALL GOOD/, out);

  // ── HTTP level: permission gates + rendered visibility ────────────────────
  const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(cwd, "data/motoschurink.db")), { fileMustExist: true });
  // one draft package (must stay invisible) and one published package (must render)
  db.prepare("INSERT INTO service_packages(name, description, price_cents, duration_minutes, vat_rate, published, archived, sort_order, checklist_steps) VALUES ('Draftpakket','',0,NULL,0.21,0,0,0,'[]')").run();
  db.prepare("INSERT INTO service_packages(name, description, price_cents, duration_minutes, vat_rate, published, archived, sort_order, checklist_steps) VALUES ('Publiekspakket','live',5000,60,0.21,1,0,1,'[]')").run();

  // spawn a server on an ephemeral port against the disposable install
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

  // unauthenticated: the admin page refuses (middleware/session gate redirects to login)
  const anon = await fetch(base + "/admin/packages", { redirect: "manual" });
  assert.ok([302, 307, 308].includes(anon.status), `unauthenticated /admin/packages should redirect, got ${anon.status}`);
  assert.match(String(anon.headers.get("location") ?? ""), /login/);

  // log in as the seeded owner and retry with the session cookie
  const headers = { origin: base };
  const auth = new FormData();
  auth.set(login.match(/name="(\$ACTION_ID_\w+)"/)[1], "");
  auth.set("username", "eigenaar");
  auth.set("password", "demo1234");
  const loginRes = await fetch(base + "/admin/login", { method: "POST", headers, redirect: "manual", body: auth });
  assert.ok([302, 303, 307].includes(loginRes.status), `login should redirect, got ${loginRes.status}`);
  const cookie = loginRes.headers.getSetCookie?.()?.[0] ?? loginRes.headers.get("set-cookie");
  assert.ok(cookie, "expected a session cookie");
  headers.cookie = cookie.split(";")[0];

  // authenticated: page renders with the package list
  const ok = await fetch(base + "/admin/packages", { headers });
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.match(html, /Publiekspakket/);
  assert.match(html, /Draftpakket/); // drafts are visible to the admin, not to visitors

  // public visibility: only published entries reach /onderhoud
  const pub = await fetch(base + "/onderhoud");
  assert.equal(pub.status, 200);
  const pubHtml = await pub.text();
  assert.match(pubHtml, /Publiekspakket/);
  assert.doesNotMatch(pubHtml, /Draftpakket/);

  console.log("ALL GOOD");
} finally {
  server?.kill();
  fs.rmSync(cwd, { recursive: true, force: true });
}
console.log("packages test OK");
