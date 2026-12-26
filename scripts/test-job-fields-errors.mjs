// Regression seed: /admin/job-fields failed writes must NOT crash the page.
// Owner report 2026-12-26: submitting an invalid veldsleutel replaced the whole admin UI with
// Next's default error screen ("This page couldn't load / A server error occurred"). Root cause:
// createFieldDefAction threw a raw Error on validation failure — no error boundary exists in
// app/, so Next 15 tears down the tree. The fix redirects back with ?error= and the page renders
// an inline <Alert>. This seed proves both branches over HTTP against a disposable install:
//   A) invalid key    → 3xx to /admin/job-fields?error=…, NO saved=1 toast flag, inline banner shown
//   B) duplicate key  → same graceful path ("Bestaat al…")
//   C) valid create + delete → success path still lands back on the page, field appears/disappears
// Plus static guards: no `throw new Error(result.error)` in the actions, page reads searchParams.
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

// ── static guards (no server needed) ───────────────────────────────────────────────────────
{
  const actions = fs.readFileSync(path.join(root, "app/admin/(app)/job-fields/actions.ts"), "utf8");
  assert.ok(!actions.includes("throw new Error(result.error)"), "actions must not throw raw errors (full-page crash)");
  assert.equal((actions.match(/actionRedirect\(`\/admin\/job-fields\?error=/g) ?? []).length, 2, "both actions redirect with ?error=");
  const page = fs.readFileSync(path.join(root, "app/admin/(app)/job-fields/page.tsx"), "utf8");
  assert.match(page, /searchParams/, "page must read ?error= from searchParams");
  assert.match(page, /Alert tone="error"/, "page must render the inline error Alert");
  const ar = fs.readFileSync(path.join(root, "lib/actionRedirect.ts"), "utf8");
  assert.match(ar, /!target\.includes\("error="\)/, "failed writes must not carry the saved=1 toast flag");
}

// ── disposable install (mirrors test-enquiries.mjs) ────────────────────────────────────────
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-jobfields-test-"));
const env = { ...process.env, BASE_PATH: "", COOKIE_SECURE: "false", SESSION_SECRET: crypto.randomUUID(), BASESTACK_SEED_PASSWORD: "***" };
// Isolation (lesson 2026-12-26): run-regressions exports BASESTACK_DB_FILE to every script, which
// silently pointed this "disposable" install at the SHARED regression DB — where earlier scripts'
// failed-login strikes/locks made the demo-owner login fail nondeterministically. Drop the variable:
// lib/db.ts then defaults to <cwd>/data (inside the temp dir) → a fresh, untouched database.
delete env.BASESTACK_DB_FILE;
let server;
try {
  for (const name of [".next", "public", "node_modules"]) fs.symlinkSync(path.join(root, name), path.join(cwd, name), "junction");
  fs.mkdirSync(path.join(cwd, "scripts"));
  fs.copyFileSync(path.join(root, "scripts/seed.mjs"), path.join(cwd, "scripts/seed.mjs"));
  execFileSync(process.execPath, ["--import", path.join(root, "scripts/ts-register.mjs"), path.join(root, "lib/db.ts")], { cwd, env });
  execFileSync(process.execPath, [path.join(cwd, "scripts/seed.mjs")], { cwd, env });

  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { cwd, env, stdio: "inherit" });

  let loginHtml;
  for (let i = 0; i < 100 && !loginHtml; i++) {
    await delay(150);
    try { loginHtml = await (await fetch(base + "/admin/login")).text(); } catch {}
  }
  assert.ok(loginHtml, "server never came up");

  // Log in as the seeded owner (same dance as enquiries/cookies-assert).
  const loginField = loginHtml.match(/name="(\$ACTION_ID_\w+)"/)[1];
  const auth = new FormData();
  auth.set(loginField, "");
  auth.set("username", "eigenaar");
  auth.set("password", "***");
  const loginRes = await fetch(base + "/admin/login", { method: "POST", headers: { origin: base }, body: auth, redirect: "manual" });
  assert.ok([302, 303, 307].includes(loginRes.status), `login should redirect, got ${loginRes.status}`);
  assert.match(String(loginRes.headers.get("location") ?? ""), /\/admin/, "login did not redirect into admin");
  const rawCookie = loginRes.headers.getSetCookie?.()?.[0] ?? loginRes.headers.get("set-cookie");
  assert.ok(rawCookie, "expected a session cookie");
  const cookie = rawCookie.split(";")[0];

  // The admin shell renders its OWN action-bound forms (lang select + two logout buttons) BEFORE
  // the page content — blind document-order picking POSTs to logoutAction instead of the field
  // actions (proved: every POST then answered 303 /admin, nothing created). Select forms by
  // their inner fields instead: create carries name="options", delete carries name="key" only.
  const formById = (html) => {
    const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0]);
    const idOf = (f) => (f.match(/name="(\$ACTION_ID_\w+)"/) ?? [])[1];
    const create = forms.map(idOf).find((id, i) => id && forms[i].includes('name="options"'));
    const del = forms.map(idOf).find((id, i) => id && forms[i].includes('name="key"') && !forms[i].includes('name="options"'));
    return { create, del };
  };
  const actionIds = (html) => Object.values(formById(html)).filter(Boolean); // [create] then [del?]
  const postAction = async (url, field, fields) => {
    const body = new FormData();
    body.set(field, "");
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    return fetch(base + url, { method: "POST", headers: { cookie, origin: base }, body, redirect: "manual" });
  };

  // Page renders for the owner and carries the create action first in document order.
  let page = await (await fetch(base + "/admin/job-fields", { headers: { cookie } })).text();
  assert.match(page, /Jobvelden|jobField/i, "job-fields page did not render");
  let ids = actionIds(page);
  assert.ok(ids.length >= 1, "no $ACTION_ID on the page");

  assert.ok(ids[0], "create-form action id not found");
  // A) Invalid key → graceful error redirect, NO saved toast flag, inline banner on follow-up.
  const badKey = await postAction("/admin/job-fields", ids[0], { key: "Bad Key!", label: "Test", type: "text" });
  assert.ok(badKey.status >= 302 && badKey.status < 400, `invalid-key POST returned ${badKey.status}, expected a redirect (raw throw = full-page crash)`);
  const errLoc = new URL(badKey.headers.get("location"), base);
  assert.match(errLoc.pathname, /\/admin\/job-fields$/, "error redirect must land back on job-fields");
  assert.match(errLoc.searchParams.get("error") ?? "", /Veldsleutel moet beginnen/, "validation message missing from ?error=");
  assert.ok(!errLoc.searchParams.has("saved"), "failed write must NOT carry the saved=1 toast flag");
  const afterErr = await (await fetch(errLoc.href, { headers: { cookie } })).text();
  assert.match(afterErr, /role="alert"/, "inline error banner missing");
  assert.match(afterErr, /Veldsleutel moet beginnen/, "banner text missing");
  assert.ok(!afterErr.includes("Application error"), "Next's default error screen leaked through");

  // C) Valid create → back on the page with the new field; duplicate key → same graceful path as A.
  const ok = await postAction("/admin/job-fields", ids[0], { key: "testveld", label: "Testveld", type: "text" });
  assert.ok(ok.status >= 200 && ok.status < 400, `valid create returned ${ok.status}`);
  page = await (await fetch(base + "/admin/job-fields", { headers: { cookie } })).text();
  assert.match(page, /Testveld/, "created field did not appear");
  ids = actionIds(page); // now: create first, then the per-definition delete form
  assert.ok(ids.length >= 2, "delete action missing after a definition exists");

  assert.ok(ids.length >= 2 && ids[1] !== ids[0], "delete-form action id not found");
  const dup = await postAction("/admin/job-fields", ids[0], { key: "testveld", label: "Testveld", type: "text" });
  const dupLoc = new URL(dup.headers.get("location"), base);
  assert.match(decodeURIComponent(dupLoc.searchParams.get("error") ?? ""), /Bestaat al/, "duplicate-key error missing");

  // C tail) Delete works and the field disappears (success path unaffected by the fix).
  const del = await postAction("/admin/job-fields", ids[1], { key: "testveld" });
  assert.ok(del.status >= 200 && del.status < 400, `delete returned ${del.status}`);
  page = await (await fetch(base + "/admin/job-fields", { headers: { cookie } })).text();
  assert.ok(!page.includes("Testveld"), "deleted field still shown");

  console.log("job-fields error handling: ALL GOOD");
} finally {
  server?.kill("SIGTERM");
  fs.rmSync(cwd, { recursive: true, force: true });
}