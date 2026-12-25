#!/usr/bin/env node
/**
 * Regression check for issue #11 — upload limits on the public trade-in form.
 *
 * Usage (from the repo root, with the app running):
 *   npm run build && PORT=3001 setsid nohup npm start &
 *   node scripts/test-inkoop-uploads.mjs            # BASE defaults to the live sub-path deploy
 *
 * Simulates a no-JS form POST (multipart/form-data with the rendered $ACTION_ID_ field,
 * exactly like a browser without JavaScript) and asserts:
 *   A. more than 6 photos is refused BEFORE any record is created (count cap),
 *   B. a valid 6-photo submission succeeds, creates the request + photo rows, then is
 *      removed again so the run leaves no trace (self-restoring, like test-login-failures.mjs),
 *   C1. an aggregate over the app-level cap (~48 MB, under the 50mb framework limit) is
 *      refused with a user-friendly error and no record,
 *   C2. an aggregate over the framework bodySizeLimit (50mb) never reaches the action
 *      (rejected at the transport layer; still no record).
 * Action-id discovery probes every $ACTION_ID_ on the page: wrong ids are side-effect-free
 * candidates and any stray newsletter subscription created while probing is cleaned up.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE ?? "http://localhost:3001/unsloth/basestack";
const MARK = "INKOOP-TEST-" + Math.random().toString(36).slice(2, 8); // per-run marker so we only touch our own rows
// Each scenario gets its own sender identity: the dedupe fingerprint (lib/abuse.ts)
// deliberately excludes free-text notes, so scenarios sharing contact fields would
// otherwise collide as "exact retries" of each other within the dedup window.
const emailFor = (marker) => `${marker.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@probe.invalid`;

const db = new Database((process.env.BASESTACK_DB_FILE ?? path.join(process.cwd(), "data", "motoschurink.db")));
const inkoopCount = () => db.prepare("SELECT COUNT(*) c, COALESCE(MAX(id),0) m FROM inkoop_requests").get();

// The synthetic photo payload for case B: a real, tiny JPEG so sharp() accepts it.
const PHOTO_BYTES = fs.readFileSync(path.join(process.cwd(), "logo.jpeg")); // 12 KB — ≥ the 1 KB per-file floor in lib/uploads.ts

function baseFields(marker, actionId) {
  const fd = new FormData();
  fd.append("name", "Test Aanvrager");
  fd.append("phone", "0612345678");
  fd.append("email", emailFor(marker));
  fd.append("kenteken", "AB-12-C");
  fd.append("mileage", "12345");
  fd.append("postcode", "1234 AB");
  fd.append("address", "Teststraat 1");
  fd.append("notes", marker);
  // MPA server actions carry their id as a hidden form field rendered by React;
  // a no-JS submission simply includes it, so the probe must too.
  if (actionId) fd.append("$ACTION_ID_" + actionId, "");
  return fd;
}

// ---- 1. discover the server-action ids rendered on the inkoop page (no-JS progressive enhancement)
const html = await (await fetch(`${BASE}/inkoop`)).text();
const actionIds = [...new Set([...html.matchAll(/name="\$ACTION_ID_([a-f0-9]+)"/g)].map((m) => m[1]))];
if (!actionIds.length) {
  console.error(`FAIL: no $ACTION_ID_ fields on ${BASE}/inkoop — is the app running (and rebuilt) with the action attribute?`);
  process.exit(1);
}

// ---- 2. identify which id belongs to submitInkoop by probing (self-restoring: marker-tagged rows are removed)
let actionField = null;
const probedRows = [];
for (const id of actionIds) {
  const before = inkoopCount();
  const probeMarker = "PROBE-" + id.slice(0, 6);
  const fd = baseFields(probeMarker, id);
  fd.append("photos", new Blob([PHOTO_BYTES], { type: "image/jpeg" }), "probe.jpg");
  const res = await fetch(`${BASE}/inkoop`, { method: "POST", body: fd, redirect: "manual" }).catch((e) => ({ status: "ERR:" + e.message }));
  const after = inkoopCount();
  if (after.c <= before.c) console.log(`  probe ${id.slice(0, 8)}…: HTTP ${res.status ?? "?"} — not the inkoop action`);
  if (after.c > before.c) {
    actionField = "$ACTION_ID_" + id;
    const maxId = db.prepare("SELECT COALESCE(MAX(id),0) m FROM inkoop_requests").get().m;
    probedRows.push(maxId); // the row(s) this probe created — removed below so probing leaves no trace
    break;
  }
  // wrong action (e.g. the footer newsletter form): undo its side effect so probing leaves no trace
  db.prepare("DELETE FROM newsletter_subscribers WHERE email = ?").run(emailFor(probeMarker));
}
if (!actionField) { console.error("FAIL: could not identify the submitInkoop action id among " + actionIds.length + " candidates"); process.exit(1); }
// remove probe rows and their upload dirs
for (const rid of probedRows) {
  db.prepare("DELETE FROM request_photos WHERE request_id = ?").run(rid);
  db.prepare("DELETE FROM inkoop_requests WHERE id = ?").run(rid);
  fs.rmSync(path.join(process.cwd(), "uploads", "inkoop", String(rid)), { recursive: true, force: true });
}

// Probing is test scaffolding, not user traffic: release the throttle/dedup slots the
// discovery consumed so every check below starts from a clean abuse-control window.
// (The inkoop scope allows max 3 submissions per 120s globally — without this reset the
// probe plus three checks would exceed the window and later checks would be throttled
// instead of exercising the behaviour they actually assert.)
db.prepare("DELETE FROM form_throttle WHERE scope = ?").run("inkoop");
db.prepare("DELETE FROM form_fingerprints WHERE scope = ?").run("inkoop");

let failures = 0;
const check = (name, ok, detail = "") => { console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail ? "  (" + detail + ")" : "")); if (!ok) failures++; };
const AID = actionField.slice("$ACTION_ID_".length); // bare id; every POST below must carry it as a hidden field like a browser does

// ---- A. count cap: 7 photos is refused before any record exists
{
  const before = inkoopCount();
  const fd = baseFields(MARK + "-A", AID);
  for (let i = 0; i < 7; i++) fd.append("photos", new Blob([PHOTO_BYTES], { type: "image/jpeg" }), `p${i}.jpg`);
  await fetch(`${BASE}/inkoop`, { method: "POST", body: fd });
  const after = inkoopCount();
  check("A: 7 photos refused, no record created", after.c === before.c && after.m === before.m, `${before.c} -> ${after.c} rows`);
}

// ---- B. happy path: exactly 6 photos succeeds, creates request + photo rows, then is fully removed
{
  const before = inkoopCount();
  const fd = baseFields(MARK + "-B", AID);
  for (let i = 0; i < 6; i++) fd.append("photos", new Blob([PHOTO_BYTES], { type: "image/jpeg" }), `p${i}.jpg`);
  await fetch(`${BASE}/inkoop`, { method: "POST", body: fd });
  const row = db.prepare("SELECT id FROM inkoop_requests WHERE notes = ? ORDER BY id DESC").get(MARK + "-B");
  check("B: 6-photo submission creates the request", !!row, row ? `id=${row.id}` : "no row found");
  if (row) {
    const photos = db.prepare("SELECT COUNT(*) c FROM request_photos WHERE request_id = ?").get(row.id).c;
    check("B: all 6 photo rows recorded", photos === 6, `${photos} rows`);
    // self-restore: remove everything this run created
    db.prepare("DELETE FROM request_photos WHERE request_id = ?").run(row.id);
    db.prepare("DELETE FROM inkoop_requests WHERE id = ?").run(row.id);
    fs.rmSync(path.join(process.cwd(), "uploads", "inkoop", String(row.id)), { recursive: true, force: true });
    const after = inkoopCount();
    check("B: run left no trace", after.c === before.c, `${before.c} -> ${after.c}`);
  }
}

// ---- C1. app-level aggregate cap: just under the framework limit, over the app's 48 MB — refused cleanly
{
  const before = inkoopCount();
  const fd = baseFields(MARK + "-C1", AID);
  const chunk = 8.3 * 1024 * 1024; // 6 × 8.3 MB ≈ 49.8 MB: under the 50mb transport cap, over the 48 MB app cap
  for (let i = 0; i < 6; i++) fd.append("photos", new Blob([new Uint8Array(chunk)], { type: "image/jpeg" }), `big${i}.jpg`);
  const res = await fetch(`${BASE}/inkoop`, { method: "POST", body: fd });
  const after = inkoopCount();
  check("C1: ~49.8MB aggregate refused by the app, no record", after.c === before.c && res.status < 500, `HTTP ${res.status}, rows ${before.c} -> ${after.c}`);
}

// ---- C2. framework cap: over 50mb the request never reaches the action — still no record
{
  const before = inkoopCount();
  const fd = baseFields(MARK + "-C2", AID);
  const chunk = 9 * 1024 * 1024; // 6 × 9 MB = 54 MB > the 50mb bodySizeLimit
  for (let i = 0; i < 6; i++) fd.append("photos", new Blob([new Uint8Array(chunk)], { type: "image/jpeg" }), `big${i}.jpg`);
  const res = await fetch(`${BASE}/inkoop`, { method: "POST", body: fd }).catch((e) => ({ status: "ERR:" + e.message }));
  const after = inkoopCount();
  check("C2: ~54MB aggregate refused at the framework, no record", after.c === before.c, `HTTP ${res.status ?? "?"}, rows ${before.c} -> ${after.c}`);
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed — no trace left behind.");
process.exit(failures ? 1 : 0);
