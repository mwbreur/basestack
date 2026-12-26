// Universal branding: the admin chrome + metadata name is owner-configurable (site_name).
// Unit level via branding-assert.mjs child process; HTTP level via a spawned server on a
// disposable installation — default "MotoSchurink", renamed to "Lego", then cleared back.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const cwd = fs.mkdtempSync(path.join(root, ".branding-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID(), BASESTACK_SEED_PASSWORD: "demo1234" };
let server;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });

  // ── unit level ────────────────────────────────────────────────────────────
  const out = execFileSync(
    process.execPath, [path.join(root, "scripts/branding-assert.mjs"), root],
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
    const win = html.slice(Math.max(0, i - 900), i + 300);
    const m = win.match(/name="(\$ACTION_ID_\w+)"/);
    assert.ok(m, `no $ACTION_ID near ${marker}`);
    return m[1];
  }

  const owner = await loginAs("eigenaar", "demo1234");

  // Default install: the brand is MotoSchurink everywhere.
  const dash = await (await fetch(base + "/admin/", { headers: owner.headers })).text();
  assert.match(dash, /<title>Dashboard — MotoSchurink admin<\/title>/, "dashboard metadata uses the default brand");
  assert.match(dash, /MotoSchurink beheerpaneel/, "dashboard subtitle interpolates the configured name");
  assert.match(dash, />Schurink</, "sidebar wordmark splits the camelCase brand with an accent");
  const pub0 = await (await fetch(base + "/", { redirect: "manual" })).text();
  assert.match(pub0, /<title>MotoSchurink —/, "public metadata uses the configured name");

  // Rename to Lego via the branding form (Huisstijl section → site_name input).
  const settings = await (await fetch(base + "/admin/settings", { headers: owner.headers })).text();
  assert.match(settings, /name="site_name"/, "settings page exposes the site_name field");
  const brandingAction = extractActionId(settings, 'name="site_name"');
  const bf = new FormData();
  bf.set(brandingAction, "");
  bf.set("site_name", "Lego");
  const post = await fetch(base + "/admin/settings", { method: "POST", headers: owner.headers, body: bf, redirect: "manual" });
  assert.ok([302, 303, 307].includes(post.status), `branding POST should redirect, got ${post.status}`);

  const after = await (await fetch(base + "/admin/", { headers: owner.headers })).text();
  assert.match(after, /<title>Dashboard — Lego admin<\/title>/, "dashboard metadata follows the rename");
  assert.match(after, /Lego beheerpaneel/, "dashboard subtitle follows the rename");
  assert.match(after, />Lego</, "sidebar shows the single-word brand whole");
  assert.ok(!after.includes("Schurink"), "old brand name is gone from the admin chrome");
  const pub1 = await (await fetch(base + "/", { redirect: "manual" })).text();
  assert.match(pub1, /<title>Lego —/, "public title follows site_name");

  // Clearing the field returns the default (override removed, not stuck empty).
  const settings2 = await (await fetch(base + "/admin/settings", { headers: owner.headers })).text();
  const brandingAction2 = extractActionId(settings2, 'name="site_name"');
  const bf2 = new FormData();
  bf2.set(brandingAction2, "");
  bf2.set("site_name", "");
  const post2 = await fetch(base + "/admin/settings", { method: "POST", headers: owner.headers, body: bf2, redirect: "manual" });
  assert.ok([302, 303, 307].includes(post2.status), `clear POST should redirect, got ${post2.status}`);
  const after2 = await (await fetch(base + "/admin/", { headers: owner.headers })).text();
  assert.match(after2, /<title>Dashboard — MotoSchurink admin<\/title>/, "clearing site_name restores the default brand");

  console.log("ALL GOOD");
} finally {
  server?.kill("SIGTERM");
  fs.rmSync(cwd, { recursive: true, force: true });
}