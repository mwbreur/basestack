// Issue #23 §3: business defaults (settings keys default_vat_rate / invoice_number_prefix /
// default_payment_terms, written by saveBusinessDefaultsAction). Mixed guard style, same as
// the other scripts:
//   1. static source checks — the contract in settings/actions.ts must keep matching the
//      consumers: resolvers read per-call, issuance threads the prefix through, the invoice
//      form prefills from the resolvers instead of hardcoding values;
//   2. behavior on disposable data — resolvers against a throwaway install (chdir-before-import
//      trick from test-modules.mjs) and the ledger generator with/without an override prefix.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { register } from "node:module";
import Database from "better-sqlite3";

// resolve hook so bare Node can import the lib/*.ts sources (extensionless relative imports)
register("./ts-hook.mjs", import.meta.url);

const root = process.cwd();
let checks = 0;
const ok = (name) => { checks++; console.log(`  ok ${name}`); };

// ── 1. static: the contract in settings/actions.ts still matches its consumers ──────────────
const defaultsSrc = fs.readFileSync(path.join(root, "lib", "invoice-defaults.ts"), "utf8");
assert.match(defaultsSrc, /export function resolveVatRate\(\): number/, "defaults module exports resolveVatRate");
assert.match(defaultsSrc, /export function resolveInvoicePrefix\(\): string/, "defaults module exports resolveInvoicePrefix");
assert.match(defaultsSrc, /export function resolveDefaultPaymentTerms\(\)/, "defaults module exports resolveDefaultPaymentTerms");
assert.match(defaultsSrc, /import \{ getSetting \} from "\.\/db"/, "resolvers read settings per call through lib/db.ts");
ok("lib/invoice-defaults.ts is a per-call resolver set wired to the settings table");

const ledgerSrc = fs.readFileSync(path.join(root, "lib", "invoice-ledger.mjs"), "utf8");
assert.match(ledgerSrc, /export function postDocument\(db, jobId, invoiceId, kind, seller, version, numberPrefix = "F-"\)/,
  "postDocument takes an optional numberPrefix defaulting to F-");
assert.ok(!/numberPrefix\s*=\s*[^"F]/.test(ledgerSrc.split("export function")[1] ?? ""),
  "no hardcoded prefix override inside the ledger");
ok("invoice-ledger.mjs generators honour the caller-supplied prefix");

const invoicesSrc = fs.readFileSync(path.join(root, "lib", "invoices.ts"), "utf8");
assert.match(invoicesSrc, /import \{ resolveInvoicePrefix \} from "\.\/invoice-defaults"/, "lib/invoices.ts imports the prefix resolver");
assert.match(invoicesSrc, /resolveInvoicePrefix\(\)/, "and calls it per issuance (no cached copy)");
ok("lib/invoices.ts issues numbers via the resolver, not a literal");

const actionSrc = fs.readFileSync(
  path.join(root, "app", "admin", "(app)", "settings", "actions.ts"),
  "utf8",
);
assert.match(actionSrc, /saveBusinessDefaultsAction/, "settings actions still expose saveBusinessDefaultsAction");
ok("business-defaults action exists on the settings page");

const pageSrc = fs.readFileSync(
  path.join(root, "app", "admin", "(app)", "service", "[id]", "page.tsx"),
  "utf8",
);
assert.match(pageSrc, /import \{resolveVatRate, resolveDefaultPaymentTerms\} from "@\/lib\/invoice-defaults"/,
  "invoice form page imports the resolvers");
assert.match(pageSrc, /resolveVatRate\(\)/, "and applies the VAT resolver as the form default");
assert.match(pageSrc, /resolveDefaultPaymentTerms\(\)/, "and applies the terms resolver as the form default");
ok("invoice form defaults come from the resolvers, not hardcoded values");

const serviceActions = fs.readFileSync(
  path.join(root, "app", "admin", "(app)", "service", "actions.ts"),
  "utf8",
);
assert.match(serviceActions, /import \{ resolveVatRate \} from "@\/lib\/invoice-defaults"/, "service actions import the VAT resolver");
assert.match(serviceActions, /resolveVatRate\(\)/, "and use it when the form field is absent/blank");
ok("service actions fall back to the business VAT default on blank input");

// ── 2a. resolvers against a disposable install (fresh settings table) ───────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "basestack-defaults-test-"));
process.chdir(tmp); // lib/db.ts resolves data/ against process.cwd() → throwaway DB inside tmp
try {
  const mod = await import(pathToFileURL(path.join(root, "lib", "invoice-defaults.ts")).href);
  const { setSetting } = await import(pathToFileURL(path.join(root, "lib", "db.ts")).href);

  // unset keys → shipped defaults
  assert.equal(mod.resolveVatRate(), 21, "default VAT is 21% when unset");
  assert.equal(mod.resolveInvoicePrefix(), "F-", "default number prefix is F-");
  assert.equal(mod.resolveDefaultPaymentTerms(), null, "no payment terms prefill when unset");
  ok("resolvers fall back to shipped defaults on a fresh install");

  // contract: invalid values are treated as no override (contract in settings/actions.ts)
  setSetting("default_vat_rate", "abc");            // non-numeric
  assert.equal(mod.resolveVatRate(), 21, "non-numeric VAT default is ignored");
  setSetting("default_vat_rate", "150");             // out of range
  assert.equal(mod.resolveVatRate(), 21, "out-of-range VAT default is ignored");
  setSetting("default_vat_rate", "");                // empty → explicit no override
  assert.equal(mod.resolveVatRate(), 21, "empty VAT default falls back to 21");
  setSetting("invoice_number_prefix", "   ");         // whitespace only
  assert.equal(mod.resolveInvoicePrefix(), "F-", "whitespace-only prefix is ignored");
  setSetting("default_payment_terms", "45");          // not one of the allowed values
  assert.equal(mod.resolveDefaultPaymentTerms(), null, "invalid terms value is ignored");
  ok("invalid values are treated as no override (or empty)" );

  // valid values round-trip through the resolvers
  setSetting("default_vat_rate", "9");
  assert.equal(mod.resolveVatRate(), 9, "valid VAT default is applied (" + 9 + "%)");
  setSetting("invoice_number_prefix", "INV-2026-");
  assert.equal(mod.resolveInvoicePrefix(), "INV-2026-", "valid prefix is used for generated numbers");
  setSetting("default_payment_terms", "30");
  assert.equal(mod.resolveDefaultPaymentTerms(), "30 dagen", "valid terms are rendered as Dutch text");
  ok("valid values are resolved as documented");

  // clears (empty string) revert to shipped defaults — round-trip safety for the setting UI
  setSetting("invoice_number_prefix", "");
  assert.equal(mod.resolveInvoicePrefix(), "F-", "clearing the prefix restores the default");
  ok("empty override clears back to the shipped default");
} finally {
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
}

// ── 2b. ledger generator behaviour with and without a prefix override ───────────────────────
{
  const db = new Database(":memory:");
  db.exec(`
CREATE TABLE invoices(id INTEGER PRIMARY KEY, job_id INTEGER UNIQUE,invoice_number TEXT, invoice_date TEXT,customer_name TEXT,vat_rate REAL,total_cents INTEGER);
CREATE TABLE service_jobs(id INTEGER PRIMARY KEY,description TEXT);
CREATE TABLE parts_catalog(id INTEGER PRIMARY KEY,name TEXT);
CREATE TABLE service_job_items(id INTEGER PRIMARY KEY,job_id INTEGER,part_id INTEGER,qty INTEGER,unit_price_cents INTEGER,label TEXT);
INSERT INTO service_jobs VALUES(1,'Maintenance'),(2,'New work');
INSERT INTO parts_catalog VALUES(1,'Oil filter');
INSERT INTO service_job_items VALUES(1,1,1,1,2500,'Oil filter fitment (labour)'),(2,2,NULL,1,0,'General labour');
INSERT INTO invoices(id, job_id, invoice_number, invoice_date, customer_name, vat_rate, total_cents) VALUES
 (1, 1, 'F-2026-001', '2026-01-15', 'Beatrix Testman', 21, 10000),
 (2, 2, NULL,          '2026-01-28', 'Carla Vette',    0,   3000);`);
  const { migrateLedger, preview, postDocument, documentFor, digest } = await import(pathToFileURL(path.join(root, "lib", "invoice-ledger.mjs")).href);
  migrateLedger(db);

  // job 1 already has a manual number → issuance stamps that number, prefix never applies
  const numbered = preview(db, 1, {});
  assert.equal(postDocument(db, 1, numbered.id, "invoice", {}, digest(numbered)), "ok");
  assert.equal(documentFor(db, 1)?.invoice_number, "F-2026-001", "manual number is preserved");
  ok("explicit invoice numbers are not re-prefixed");

  // job 2 has no number → generated with the default prefix
  const plain = preview(db, 2, {});
  assert.equal(postDocument(db, 2, plain.id, "invoice", {}, digest(plain)), "ok");
  assert.equal(documentFor(db, 2)?.invoice_number, "F-000002", "default prefix F- is applied to generated numbers (sequence counts all issued documents)");
  ok("generated numbers carry the default prefix");

  // a caller-supplied prefix overrides the default (round-trips through lib/invoices.ts post())
  const { setSetting } = await import(pathToFileURL(path.join(root, "lib", "db.ts")).href);
  setSetting("invoice_number_prefix", "INV-2026-");
  db.exec("INSERT INTO service_jobs(id, description) VALUES(3,'Test job without number')");
  db.exec("INSERT INTO invoices(id, job_id, invoice_number, invoice_date, customer_name, vat_rate, total_cents) VALUES(3, 3, NULL, '2026-02-10', 'Nameless DE tester', 21, 12345)");
  db.exec("INSERT INTO service_job_items(job_id, part_id, qty, unit_price_cents, label) VALUES(3, NULL, 1, 12345, 'General labour')");
  const noNumber = preview(db, 3, {});
  assert.equal(postDocument(db, 3, noNumber.id, "invoice", {}, digest(noNumber), "INV-2026-"), "ok");
  assert.equal(documentFor(db, 3)?.invoice_number, "INV-2026-000003", "caller prefix is used for generated numbers (sequence continues across prefixes)");
  ok("caller-supplied prefix overrides the default number generation");

  // credit documents are still C-prefixed even when an override exists
  setSetting("invoice_number_prefix", "");
  const creditVersion = digest(documentFor(db, 3)); // issued snapshot is what a credit references
  const creditResult = postDocument(db, 3, noNumber.id ?? documentFor(db, 3).id, "credit", {}, creditVersion, "OVERRIDE-IGNORED");
  assert.equal(creditResult, "ok", "credit issuance succeeds");
  assert.match(documentFor(db, 3, "credit")?.invoice_number ?? "", /^C-\d{6}$/, "credit numbers stay C-prefixed even with a prefix override in effect");
  ok("credit numbers are kept C-prefixed");
}

console.log(`test-invoice-defaults: all ${checks} check groups passed`);
