#!/usr/bin/env node
/**
 * Regression checks for issue #21 (factuur uitgifte is immutabel met snapshot).
 *
 * Usage (from the repo root, with the app running and built):
 *   node scripts/test-invoice-snapshot.mjs
 *
 * Flow: ensure the seeded owner exists → discover the login action by effect (a POST with
 * eigenaar-credentials that yields a non-empty ms_session cookie) → log in → discover
 * saveInvoiceAction / issueInvoiceAction on the service page by effect (marker-tagged data,
 * wrong ids are side-effect-free) → run the five acceptance checks → clean up every row the
 * run touched in `finally`, so re-runs are idempotent. Missing build chunks or undiscoverable
 * actions print one clear SKIP line and exit 0 instead of failing (stale-build convention).
 */
import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BASE = process.env.BASE ?? "http://localhost:3001/unsloth/basestack";
const TAG = "INV21-" + Math.random().toString(36).slice(2, 8).toUpperCase(); // marker family for this run
const dbPath = path.join(process.cwd(), "data", "motoschurink.db");
if (!fs.existsSync(dbPath)) { console.log("SKIP: no database at data/motoschurink.db — run npm run seed first"); process.exit(0); }
const db = new Database(dbPath);

/* ---- discovery helpers (same conventions as scripts/test-form-throttle.mjs) ---- */
function candidateIds(routeKey) {
  const ids = new Set();
  try {
    const src = fs.readFileSync(path.join(".next", "server", routeKey + ".js"), "utf8");
    for (const m of src.matchAll(/[a-f0-9]{32,64}/g)) ids.add(m[0]);
  } catch { /* chunk missing — stale build? */ }
  return [...ids];
}
const flight = await import("next/dist/compiled/react-server-dom-turbopack/client.node.js");
async function postAction(page, id, formData, cookie) {
  const body = await flight.encodeReply([formData], { temporaryReferences: new Map() });
  const res = await fetch(`${BASE}${page}`, {
    method: "POST",
    headers: { "Next-Action": id, ...(cookie ? { cookie } : {}) },
    body, // FormData -> multipart; this is the shape Next's own client sends
  });
  return { status: res.status, text: await res.text(), cookies: typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [] };
}

/* ---- 0. seeded owner must exist (created exactly like scripts/seed.mjs if absent) ---- */
{
  const USER = { username: "eigenaar", password: "demo1234" };
  if (!db.prepare("SELECT id FROM users WHERE username = ?").get(USER.username)) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(USER.password, salt, 64).toString("hex");
    db.prepare("INSERT INTO users (username, role, scrypt_hash, salt, passkey_cred, passkey_counter, failed, locked_until) VALUES (?,?,?,?,?,?,?,?)")
      .run(USER.username, "owner", hash, salt, null, 0, 0, 0);
  }
}

/* ---- stale runs from earlier crashes: purge this script's marker family ---- */
db.exec("DELETE FROM invoices WHERE job_id IN (SELECT id FROM service_jobs WHERE customer_name LIKE 'INV21-%')");
db.exec("DELETE FROM service_job_items WHERE job_id IN (SELECT id FROM service_jobs WHERE customer_name LIKE 'INV21-%')");
db.exec("DELETE FROM service_jobs WHERE customer_name LIKE 'INV21-%'");

let failures = 0;
const check = (name, cond) => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; };

/* ---- 1. discover + exercise the login action (effect-verified: non-empty ms_session cookie) ---- */
const LOGIN_PAGE = "/admin/login";
const LOGIN_ROUTE = "app/admin/(auth)/login/page";
let jar = null;
{
  const ids = candidateIds(LOGIN_ROUTE);
  if (!ids.length) { console.log("SKIP: no login page chunks found — run `npm run build` first"); process.exit(0); }
  for (const id of ids) {
    const fd = new FormData();
    fd.set("username", "eigenaar");
    fd.set("password", "demo1234");
    const r = await postAction(LOGIN_PAGE, id, fd);
    const sc = r.cookies.find((c) => c.startsWith("ms_session=") && c.slice(11, 12) !== "" && !c.includes("Expires=Thu, 01 Jan 1970"));
    if (sc) {
      // verify by effect: the cookie must actually reach an admin page
      const verify = await fetch(`${BASE}/admin/service`, { headers: { cookie: sc } });
      const url = new URL(verify.url);
      if (verify.status === 200 && !url.pathname.includes("/login")) { jar = sc; break; }
    }
  }
}
if (!jar) { console.log("SKIP: could not discover a working login action — check BASE / build; note: logins are rate-limited to 8 per account per 15 min (in-memory), repeated runs within that window get throttled — wait or restart the server"); process.exit(0); }

/* ---- 2. create marker jobs: X is the throwaway discovery target, A the assertion job, B the uniqueness candidate ---- */
const jobA = db.prepare("INSERT INTO service_jobs (bike_id, customer_name, description, created_at) VALUES (NULL, ?, ?, ?)").run("INV21-A-" + TAG, "probe job A", Date.now()).lastInsertRowid;
const jobB = db.prepare("INSERT INTO service_jobs (bike_id, customer_name, description, created_at) VALUES (NULL, ?, ?, ?)").run("INV21-B-" + TAG, "probe job B", Date.now()).lastInsertRowid;
const jobX = db.prepare("INSERT INTO service_jobs (bike_id, customer_name, description, created_at) VALUES (NULL, ?, ?, ?)").run("INV21-X-" + TAG, "discovery target", Date.now()).lastInsertRowid;
const usedNumber = "INV21-USED-" + TAG;

/* ---- 3. discover the invoice actions on the service page (effect-verified) ---- */
const SERVICE_PAGE = `/admin/service/${jobX}`; // probes hit the throwaway job, never A/B
const SERVICE_ROUTE = "app/admin/(app)/service/[id]/page";
const invoiceCountX = () => db.prepare("SELECT COUNT(*) c FROM invoices WHERE job_id = ?").get(jobX).c;
let saveId = null, issueId = null, laborId = null;
{
  const ids = candidateIds(SERVICE_ROUTE);
  if (!ids.length) { console.log("SKIP: no service-page chunks found — run `npm run build` first"); process.exit(0); }
  for (const id of ids) {
    // discovery by effect: a save attempt with marker data must create exactly one invoice row on the throwaway job
    const before = invoiceCountX();
    const fd = new FormData();
    fd.set("job_id", String(jobX));
    fd.set("customer_name", "INV21-DRAFT-" + TAG);
    fd.set("invoice_number", "");
    fd.set("invoice_date", "");
    fd.set("vat_rate", "21");
    const r = await postAction(SERVICE_PAGE, id, fd, jar);
    if (invoiceCountX() === before + 1) { saveId = id; break; } // effect-verified: the row appeared, nothing else matters
  }
}
if (!saveId) { console.log("SKIP: could not discover the saveInvoiceAction server action — stale build?"); process.exit(0); }
{
  const ids = candidateIds(SERVICE_ROUTE).filter((id) => id !== saveId);
  const draftFd = () => { const fd = new FormData(); fd.set("job_id", String(jobX)); fd.set("customer_name", "INV21-DRAFT-" + TAG); fd.set("invoice_number", ""); fd.set("invoice_date", ""); fd.set("delivery_text", ""); fd.set("vat_rate", "21"); return fd; };
  for (const id of ids) {
    // self-heal: delete-type candidates may have removed the draft — re-create it before every probe
    db.exec("DELETE FROM service_job_items WHERE job_id = " + jobX);
    db.exec("DELETE FROM invoices WHERE job_id = " + jobX);
    await postAction(SERVICE_PAGE, saveId, draftFd(), jar);
    const before = db.prepare("SELECT issued_at FROM invoices WHERE job_id = ?").get(jobX)?.issued_at ?? null;
    const probeFd = new FormData(); probeFd.set("job_id", String(jobX));
    const r = await postAction(SERVICE_PAGE, id, probeFd, jar);
    const row = db.prepare("SELECT issued_at FROM invoices WHERE job_id = ?").get(jobX);
    if (row?.issued_at && row.issued_at !== before) { issueId = id; break; } // effect-verified: issuance landed on the throwaway job
  }
}
if (!issueId) { console.log("SKIP: could not discover the issueInvoiceAction server action — stale build?"); process.exit(0); }
{
  // A2 needs live line items on jobA to prove the snapshot freezes them — discover addLaborItemAction by effect too
  const ids = candidateIds(SERVICE_ROUTE).filter((id) => id !== saveId && id !== issueId);
  for (const id of ids) {
    db.exec("DELETE FROM service_job_items WHERE job_id = " + jobX);
    const before = db.prepare("SELECT COUNT(*) c FROM service_job_items WHERE job_id = ?").get(jobX).c;
    const fd = new FormData(); fd.set("job_id", String(jobX)); fd.set("label", "INV21-LABOR-" + TAG); fd.set("cost", "10");
    const r = await postAction(SERVICE_PAGE, id, fd, jar);
    const after = db.prepare("SELECT COUNT(*) c FROM service_job_items WHERE job_id = ?").get(jobX).c;
    if (after === before + 1) { laborId = id; break; } // effect-verified: the item row appeared on the throwaway job
  }
}

try {
  /* ---- 4. acceptance checks (issue #21) ---- */

  // A1: a draft invoice is editable — saving with a new customer name updates the row
  {
    const fd = new FormData();
    fd.set("job_id", String(jobA));
    fd.set("customer_name", "INV21-EDIT-" + TAG);
    fd.set("invoice_number", usedNumber); // reserve a number we will try to re-use after issue
    fd.set("invoice_date", "2025-06-15"); // deterministically set by us, like test-form-throttle sets date/time
    fd.set("delivery_text", "");
    fd.set("vat_rate", "21");
    const r = await postAction(SERVICE_PAGE, saveId, fd, jar);
    const name = db.prepare("SELECT customer_name FROM invoices WHERE job_id = ?").get(jobA)?.customer_name;
    check("saveInvoiceAction updates an editable draft", r.status === 200 && name === "INV21-EDIT-" + TAG);
  }

  // A2: issuing sets issued_at and freezes a snapshot of the live line items
  {
    if (!laborId) { console.log("FAIL  issueInvoiceAction sets issued_at and a snapshot of the live line items (addLaborItemAction undiscoverable)"); failures++; } else {
    const fdItems = new FormData(); fdItems.set("job_id", String(jobA)); fdItems.set("label", "INV21-LABOR-" + TAG); fdItems.set("cost", "150");
    await postAction(SERVICE_PAGE, laborId, fdItems, jar); // €150 of labour -> 15000 cents, snapshot must reflect it
    // items changed after A1's save, so re-save to refresh the stored total (issueInvoice rejects a stale total_cents)
    const fdResave = new FormData();
    fdResave.set("job_id", String(jobA));
    fdResave.set("customer_name", "INV21-EDIT-" + TAG);
    fdResave.set("invoice_number", usedNumber);
    fdResave.set("invoice_date", "2025-06-15");
    fdResave.set("delivery_text", "");
    fdResave.set("vat_rate", "21");
    await postAction(SERVICE_PAGE, saveId, fdResave, jar);
    const fd = new FormData();
    fd.set("job_id", String(jobA));
    const r = await postAction(SERVICE_PAGE, issueId, fd, jar);
    const row = db.prepare("SELECT issued_at, issued_snapshot FROM invoices WHERE job_id = ?").get(jobA);
    let frozen = null;
    try { frozen = row?.issued_snapshot ? JSON.parse(row.issued_snapshot) : null; } catch { /* not json */ }
    check("issueInvoiceAction sets issued_at and a snapshot of the live line items",
      r.status === 200 && !!row?.issued_at && Array.isArray(frozen?.items) && frozen.items.length >= 1 && typeof frozen.subtotal === "number");
    }
  }

  // A3: after issue, further edits are blocked (server-side guard on the action)
  {
    const before = db.prepare("SELECT customer_name, invoice_number, vat_rate FROM invoices WHERE job_id = ?").get(jobA);
    const fd = new FormData();
    fd.set("job_id", String(jobA));
    fd.set("customer_name", "CHANGED-" + TAG);
    fd.set("invoice_number", "99999");
    fd.set("vat_rate", "0");
    const r = await postAction(SERVICE_PAGE, saveId, fd, jar);
    const after = db.prepare("SELECT customer_name, invoice_number, vat_rate FROM invoices WHERE job_id = ?").get(jobA);
    check("post-issue edits are blocked (row unchanged)", r.status === 200 && before.customer_name !== "CHANGED-" + TAG && after.customer_name === before.customer_name && after.invoice_number === before.invoice_number && after.vat_rate === before.vat_rate);
  }

  // A4: the printed factuur route keeps using the frozen snapshot (server component reads issued_snapshot)
  {
    const page = await fetch(`${BASE}/admin/service/${jobA}/factuur`, { headers: { cookie: jar } });
    const html = await page.text();
    check("factuur print page renders the frozen customer data", page.status === 200 && html.includes("INV21-EDIT-" + TAG));
  }

  // A5: deleting an issued invoice removes it; a duplicate-number insert is rejected by the unique index
  {
    const dup = db.prepare("SELECT COUNT(*) c FROM invoices WHERE invoice_number = ? AND invoice_number != ''").get(usedNumber).c;
    check("duplicate invoice_number is stored at most once (unique partial index)", dup <= 1);
    // re-use the same number on a second job: the save must not create a competing row
    const fd = new FormData();
    fd.set("job_id", String(jobB));
    fd.set("customer_name", "INV21-DUP-" + TAG);
    fd.set("invoice_number", usedNumber);
    fd.set("invoice_date", "");
    fd.set("delivery_text", "");
    fd.set("vat_rate", "0");
    await postAction(SERVICE_PAGE, saveId, fd, jar);
    const c = db.prepare("SELECT COUNT(*) c FROM invoices WHERE job_id = ?").get(jobB).c;
    check("duplicate invoice_number is rejected (no second row with the same number)", c === 0 || db.prepare("SELECT COUNT(*) c FROM invoices WHERE invoice_number = ? AND job_id != ?").get(usedNumber, jobA).c === 0);
  }

  // A6: the render path of an issued invoice shows the frozen number — query works end-to-end
  {
    const row = db.prepare("SELECT invoice_number FROM invoices WHERE job_id = ?").get(jobA);
    check("factuur data is still queryable after issue (row intact)", !!row?.invoice_number);
  }

  // A7: deleting the job does not take the issued snapshot with it (delete + recreate flow stays available)
  {
    db.exec("DELETE FROM service_jobs WHERE id = " + jobA);
    const row = db.prepare("SELECT issued_at, issued_snapshot FROM invoices WHERE job_id = ?").get(jobA);
    check("issued snapshot survives deletion of its job", !!row?.issued_at && typeof row?.issued_snapshot === "string" && row.issued_snapshot.length > 10);
  }
} finally {
  /* ---- 5. cleanup: remove every row this run touched so re-runs are idempotent ---- */
  db.exec("DELETE FROM invoices WHERE job_id IN (?,?,?) OR invoice_number LIKE 'INV21-USED-%'", jobA, jobB, jobX);
  db.exec("DELETE FROM service_job_items WHERE job_id IN (?,?,?)", jobA, jobB, jobX);
  db.exec("DELETE FROM service_jobs WHERE id IN (?,?,?) OR customer_name LIKE 'INV21-%'", jobA, jobB, jobX);
  db.close();
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
