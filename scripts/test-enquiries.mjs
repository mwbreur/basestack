// Issue #28: unified enquiry pipeline on a disposable installation.
// Mirrors test-packages.mjs: unit level via enquiries-assert.mjs child process,
// HTTP level via a spawned server against the disposable install.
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
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-enquiries-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID(), BASESTACK_SEED_PASSWORD: "demo1234" };
let server;
try {
  // Symlink the built app + deps so `next start` resolves inside the disposable install.
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  // First pass over lib/db.ts creates the schema (enquiry_overlay + seeded defaults).
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  // Seed idempotent demo data (owner user + inkoop/afspraak enquiries).
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });

  // ── unit level: status transitions, ownership, search filters, conversion ───
  const out = execFileSync(
    process.execPath, [path.join(root, "scripts/enquiries-assert.mjs"), root],
    { cwd, env, encoding: "utf8" },
  );
  assert.match(out, /ALL GOOD/, out);

  // ── HTTP level: permission gate + rendered pipeline ─────────────────────────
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

  // unauthenticated: the pipeline page refuses (session gate redirects to login)
  const anon = await fetch(base + "/admin/crm", { redirect: "manual" });
  assert.ok([302, 303, 307].includes(anon.status), `unauthenticated /admin/crm should redirect, got ${anon.status}`);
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

  // authenticated: the pipeline shows the seeded enquiries
  const ok = await fetch(base + "/admin/crm", { headers });
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.match(html, /Kees de Vries/);
  assert.match(html, /Willem Bakker/);

  // query filter narrows the list server-side
  const filtered = await fetch(base + "/admin/crm?q=Henny", { headers });
  assert.equal(filtered.status, 200);
  const filteredHtml = await filtered.text();
  assert.match(filteredHtml, /Henny B\./);
  assert.doesNotMatch(filteredHtml, /Kees de Vries/);

  // empty state for a filter that matches nothing
  const empty = await fetch(base + "/admin/crm?q=nonmatching-zzz", { headers });
  assert.equal(empty.status, 200);
  assert.match(await empty.text(), /Geen aanvragen/);

  console.log("ALL GOOD");
} finally {
  server?.kill();
  fs.rmSync(cwd, { recursive: true, force: true });
}
console.log("enquiries test OK");
