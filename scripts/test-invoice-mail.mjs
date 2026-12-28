// Invoice mailing regression suite (owner request 2026-12-28):
//   • lib/invoice-mail.ts — template fill (nl/en), mailto href shape, snapshot projection;
//   • sendInvoiceEmail() guard ladder: no posted document → no-email; no customer address on
//     the snapshot → no-email; SMTP not configured → no-smtp; happy path sends to the frozen
//     snapshot address with the filled templates (transport injected — no network, no creds);
//   • lib/db.ts customer_email column survives saveInvoice round-trip and is frozen into the
//     posted invoice_documents snapshot; listPosted projects it.
//
// Hermetic by design — safe standalone AND under scripts/run-regressions.mjs:
//   • own throwaway SQLite via BASESTACK_DB_FILE (Issue #68 mechanism) → data/*.db never touched;
//   • SESSION_SECRET pinned before import so lib/auth's loadSecret() never writes data/.secret;
//   • TS loading + virtual stub for the Next-only modules, mirroring scripts/test-invoice-stock.mjs.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
let checks = 0;
const ok = (msg) => { checks++; console.log(`  ok ${msg}`); };

process.env.SESSION_SECRET = "invoice-mail-regression-secret-0123456789abcdef";
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "invoice-mail-"));
const dbFile = path.join(tmpRoot, "invoice-mail-test.db");
process.env.BASESTACK_DB_FILE = dbFile;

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

const { saveInvoice, setSetting } = await import(new URL("../lib/db.ts", import.meta.url).href);
const { readInvoice, post } = await import(new URL("../lib/invoices.ts", import.meta.url).href);
const { listPosted, documentFor } = await import(new URL("../lib/invoice-ledger.mjs", import.meta.url).href);
const { fillInvoiceMail, invoiceMailtoHref, mailFieldsFromSnapshot, sendInvoiceEmail } =
  await import(new URL("../lib/invoice-mail.ts", import.meta.url).href);

// ── fixtures: one job per scenario, posted through the real ledger pipeline ───────────────
const Database = (await import("better-sqlite3")).default;
const db = new Database(dbFile, { fileMustExist: true });

// job A: with e-mail · job B: without e-mail · job C: draft only (never posted)
const jobIdA = (() => {
  const id = Number(db.prepare("INSERT INTO service_jobs (description) VALUES (?)").run("test job").lastInsertRowid);
  db.prepare("INSERT INTO service_job_items (job_id, kind, label, qty, unit_price_cents) VALUES (?,'labor','werk',1,2500)").run(id);
  saveInvoice(id, { customer_name: "Jan Preijer", customer_email: "jan@voorbeeld.nl", vat_rate: 21 });
  const { invoice, version } = readInvoice(id);
  assert.equal(invoice.customer_email, "jan@voorbeeld.nl", "customer_email survives the saveInvoice round-trip");
  assert.equal(post(id, invoice.id, false, version), "ok", "posting succeeds for job A");
  return id;
})();
const jobIdB = (() => {
  const id = Number(db.prepare("INSERT INTO service_jobs (description) VALUES (?)").run("test job").lastInsertRowid);
  db.prepare("INSERT INTO service_job_items (job_id, kind, label, qty, unit_price_cents) VALUES (?,'labor','werk',1,2500)").run(id);
  saveInvoice(id, { customer_name: "Zonder Adres", vat_rate: 21 });
  const { invoice, version } = readInvoice(id);
  assert.equal(post(id, invoice.id, false, version), "ok", "posting succeeds for job B");
  return id;
})();
const jobIdC = (() => {
  const id = Number(db.prepare("INSERT INTO service_jobs (description) VALUES (?)").run("test job").lastInsertRowid);
  db.prepare("INSERT INTO service_job_items (job_id, kind, label, qty, unit_price_cents) VALUES (?,'labor','werk',1,2500)").run(id);
  saveInvoice(id, { customer_name: "Concept Klant", customer_email: "concept@voorbeeld.nl", vat_rate: 21 });
  return id; // draft only — never posted
})();

// ── A. projection + snapshot freeze ────────────────────────────────────────────────────────
{
  const snap = documentFor(db, jobIdA, "invoice");
  assert.equal(snap.customer_email, "jan@voorbeeld.nl", "posted snapshot freezes the customer e-mail");
  ok("snapshot carries customer_email");
  const row = listPosted(db).find((r) => r.job_id === jobIdA);
  assert.ok(row, "listPosted sees job A");
  assert.equal(row.customer_email, "jan@voorbeeld.nl", "listPosted projects customer_email");
  ok("listPosted projects customer_email");
  const rowB = listPosted(db).find((r) => r.job_id === jobIdB);
  assert.equal(rowB.customer_email, null, "address-less invoice projects null (mailto fallback territory)");
  ok("missing address ⇒ null projection");
}

// ── B. template fill + mailto shape (pure) ────────────────────────────────────────────────
{
  const f = { customerName: "Jan Preijer", number: "F-000001", jobId: 42, grossCents: 3025, sellerName: "MotoSchurink" };
  const nl = fillInvoiceMail("nl", f);
  assert.ok(nl.subject.includes("F-000001") && nl.subject.includes("MotoSchurink"), "nl subject filled");
  assert.ok(nl.text.includes("Beste Jan Preijer") && !/[{]\w+[}]/.test(nl.text), "nl body filled, no leftover placeholders");
  const en = fillInvoiceMail("en", f);
  assert.ok(en.text.includes("Dear Jan Preijer"), "en body filled");
  ok("fillInvoiceMail nl/en template substitution");
  const href = invoiceMailtoHref("nl", { ...f, customerName: null });
  assert.ok(href.startsWith("mailto:?subject="), "mailto href shape");
  assert.ok(href.includes(encodeURIComponent("klant")), "empty name falls back to 'klant' inside the encoded body");
  ok("invoiceMailtoHref shape + anonymous fallback");
  const proj = mailFieldsFromSnapshot({ customer_name: "x", invoice_number: "F-9", gross_cents: 100, customer_email: " a@b.nl " }, 7);
  assert.equal(proj.email, "a@b.nl", "snapshot email trimmed");
  assert.equal(proj.number, "F-9");
  ok("mailFieldsFromSnapshot trims + defaults");
}

// ── C. send guard ladder + happy path (injected transport) ────────────────────────────────
{
  // no SMTP configured at all
  assert.deepEqual(await sendInvoiceEmail(jobIdA, "nl"), { status: "no-smtp" }, "no smtp config ⇒ no-smtp");
  ok("sendInvoiceEmail ⇒ no-smtp when SMTP unconfigured");

  setSetting("smtp", JSON.stringify({ host: "smtp.test", port: 465, user: "user", pass: "app-pass" }));

  // posted document without an address
  assert.deepEqual(await sendInvoiceEmail(jobIdB, "nl"), { status: "no-email" }, "snapshot without address ⇒ no-email");
  ok("sendInvoiceEmail ⇒ no-email for address-less invoices");

  // never-posted draft (documentFor finds nothing)
  assert.deepEqual(await sendInvoiceEmail(jobIdC, "nl"), { status: "no-email" }, "unposted job ⇒ no-email");
  ok("sendInvoiceEmail ⇒ no-email for unposted jobs");

  // happy path — captured mail, no network
  const captured = [];
  const res = await sendInvoiceEmail(jobIdA, "nl", { send: async (_cfg, mail) => { captured.push(mail); } });
  assert.equal(res.status, "sent");
  assert.equal(res.to, "jan@voorbeeld.nl", "sends to the frozen snapshot address");
  assert.equal(captured.length, 1, "exactly one message");
  const [mail] = captured;
  assert.equal(mail.to, "jan@voorbeeld.nl");
  assert.ok(mail.subject.includes("Factuur"), "nl subject template used server-side");
  assert.ok(mail.text.includes("Beste Jan Preijer") && mail.text.includes("F-"), "body filled with customer + number");
  ok("sendInvoiceEmail happy path (injected transport)");

  // transport failure propagates — the action layer catches and surfaces it
  await assert.rejects(
    sendInvoiceEmail(jobIdA, "nl", { send: async () => { throw new Error("AUTH failed"); } }),
    /AUTH failed/,
    "SMTP errors propagate to the caller",
  );
  ok("sendInvoiceEmail propagates transport errors");
}

console.log(`invoice-mail regressions: ${checks} checks OK`);
db.close();
fs.rmSync(tmpRoot, { recursive: true, force: true });