// Issue #105: catalog stock must move exactly once per *successful* posting and never for
// rejected outcomes — the regression class PR #103 fixed (post() used to call
// adjustCatalogStockForJob even when postDocument returned state/draft/stale/number).
// Pure DB-level assertions on lib/invoices.ts::post against a throwaway SQLite file.
//
// Hermetic by design — safe standalone AND under scripts/run-regressions.mjs:
//   • own throwaway SQLite via BASESTACK_DB_FILE (Issue #68 mechanism) → data/*.db never touched;
//   • SESSION_SECRET pinned before import so lib/auth's loadSecret() never writes data/.secret;
//   • TS loading + virtual stub for the Next-only "server-only" import (lib/uploads.ts),
//     mirroring scripts/test-newsletter-mailer.mjs — in-process register(), no re-exec.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
process.env.SESSION_SECRET = "stock-regression-secret-0123456789abcdef0123456789";
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "invoice-stock-"));
const dbFile = path.join(tmpRoot, "invoice-stock-test.db");
process.env.BASESTACK_DB_FILE = dbFile;

// ── loader hooks: TS transpile + stub for the Next-only modules ──────────────────────────
register(pathToFileURL(path.join(ROOT, "scripts", "ts-hook.mjs")).href);
const STUBBED = ["server-only", "next/headers", "next/navigation"];
const stubHook = path.join(tmpRoot, "next-stub-hook.mjs");
fs.writeFileSync(
  stubHook,
  `const S = ${JSON.stringify(STUBBED)};
export async function resolve(specifier, context, nextResolve) {
  if (S.includes(specifier)) return { url: "virtual:next-stub", format: "module", shortCircuit: true };
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  if (url === "virtual:next-stub") return {
    format: "module",
    source: "const nf=(m)=>(...a)=>{throw new Error(m+' called outside request scope');}; export const cookies=nf('cookies'); export const headers=nf('headers'); export const redirect=nf('redirect'); export default {};",
    shortCircuit: true,
  };
  return nextLoad(url, context);
}`,
);
register(pathToFileURL(stubHook).href);

const { post, readInvoice } = await import(new URL("../lib/invoices.ts", import.meta.url).href);
const { documentFor, digest } = await import(new URL("../lib/invoice-ledger.mjs", import.meta.url).href);
const Database = (await import("better-sqlite3")).default;

const db = new Database(dbFile, { fileMustExist: true });
const mkJob = (desc) => Number(db.prepare("INSERT INTO service_jobs (description) VALUES (?)").run(desc).lastInsertRowid);
const addPart = (name, stock) =>
  Number(db.prepare("INSERT INTO parts_catalog (name, price_cents, buy_price_cents, stock_qty) VALUES (?,?,?,?)").run(name, 2500, 1000, stock).lastInsertRowid);
const addItem = (jobId, partId, qty) =>
  db.prepare("INSERT INTO service_job_items (job_id, kind, part_id, qty, unit_price_cents) VALUES (?,'part',?,?,?)").run(jobId, partId, qty, 2500);
const addInvoice = (jobId, customer) =>
  Number(db.prepare("INSERT INTO invoices (job_id, customer_name, vat_rate) VALUES (?,?,21)").run(jobId, customer).lastInsertRowid);
const stockOf = (partId) => db.prepare("SELECT stock_qty FROM parts_catalog WHERE id=?").get(partId).stock_qty;
// Version for post(): readInvoice computes the SAME digest preview()/postDocument() see
// (same internal seller resolution), so no hand-rolled seller object can drift from it.
const versionOf = (jobId) => readInvoice(jobId).version;

try {
  // 1. Successful invoice deducts EACH part quantity exactly once.
  const pOil = addPart("Oil filter", 5);
  const pPlug = addPart("Spark plug", 9);
  const job1 = mkJob("Beurt + remmen");
  addItem(job1, pOil, 2);
  addItem(job1, pPlug, 3);
  const inv1 = addInvoice(job1, "Jan Jansen");
  assert.equal(post(job1, inv1, false, versionOf(job1)), "ok", "successful invoice posts");
  assert.equal(stockOf(pOil), 3, "invoice deducts oil quantity exactly once (5→3)");
  assert.equal(stockOf(pPlug), 6, "invoice deducts plug quantity exactly once (9→6)");

  // 2. Replaying an already-posted invoice does NOT deduct again → "state".
  assert.equal(post(job1, inv1, false, versionOf(job1)), "state", "replayed post is rejected as state");
  assert.equal(stockOf(pOil), 3, "replay moves no stock");
  assert.equal(stockOf(pPlug), 6, "replay moves no stock");

  // 3. A stale attempt does NOT change stock; the corrected version then posts once.
  const job2 = mkJob("APK afkeuren");
  const pBrake = addPart("Remblok", 7);
  addItem(job2, pBrake, 1);
  const inv2 = addInvoice(job2, "Pietje Puls");
  const staleVersion = versionOf(job2);
  db.prepare("UPDATE service_job_items SET unit_price_cents=3000 WHERE job_id=?").run(job2); // invalidates the digest
  assert.equal(post(job2, inv2, false, staleVersion), "stale", "changed-after-draft post is rejected as stale");
  assert.equal(stockOf(pBrake), 7, "stale attempt moves no stock");
  assert.equal(post(job2, inv2, false, versionOf(job2)), "ok", "corrected version posts");
  assert.equal(stockOf(pBrake), 6, "successful post deducts exactly once (7→6)");

  // 4. A successful credit restores the original quantities exactly once; replay → "state".
  const original1 = documentFor(db, job1, "invoice");
  assert.ok(original1, "posted invoice is retrievable from the ledger");
  assert.equal(post(job1, inv1, true, digest(original1)), "ok", "credit posts");
  assert.equal(stockOf(pOil), 5, "credit restores oil exactly once (3→5)");
  assert.equal(stockOf(pPlug), 9, "credit restores plug exactly once (6→9)");
  assert.equal(post(job1, inv1, true, digest(original1)), "state", "replayed credit is rejected as state");
  assert.equal(stockOf(pOil), 5, "replayed credit moves no stock");
  assert.equal(stockOf(pPlug), 9, "replayed credit moves no stock");

  // 5. A reserved-number conflict does NOT move stock (job3 keeps its parts untouched).
  const job3 = mkJob("Number clash");
  const pClash = addPart("Luchtfilter", 4);
  addItem(job3, pClash, 1);
  db.prepare("INSERT INTO invoice_legacy (invoice_id, number, metadata) VALUES (999001, 'CLASH-1', '{}')").run();
  const inv3 = addInvoice(job3, "Jan Jansen");
  db.prepare("UPDATE invoices SET invoice_number='clash-1' WHERE id=?").run(inv3);
  assert.equal(post(job3, inv3, false, versionOf(job3)), "number", "reserved number is rejected");
  assert.equal(stockOf(pClash), 4, "rejected post moves no stock");

  // 6. A missing draft does NOT move stock.
  const job4 = mkJob("Geen concept");
  const pNoDraft = addPart("Ketting", 2);
  addItem(job4, pNoDraft, 1);
  assert.equal(post(job4, 424242, false, ""), "draft", "post without an invoices row is rejected as draft");
  assert.equal(stockOf(pNoDraft), 2, "rejected post moves no stock");

  // 7. Invalid state transition: a credit without a posted invoice → "state". (Atomicity of
  // ledger+stock itself is guaranteed by post()'s single .immediate() transaction — a
  // failure inside it rolls back both writes; the rejected-result cases above are the
  // observable half of that guarantee.)
  const job5 = mkJob("Credit zonder factuur");
  assert.equal(post(job5, 1, true, ""), "state", "credit without a posted invoice is rejected as state");

  console.log("test-invoice-stock: ALL GOOD");
} finally {
  db.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}