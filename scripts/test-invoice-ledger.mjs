import assert from "node:assert/strict";
import Database from "better-sqlite3";
import {
  migrateLedger,
  preview,
  documentFor,
  postDocument,
  digest,
  totals,
  listPosted,
} from "../lib/invoice-ledger.mjs";

const db = new Database(":memory:");
db.exec(`
CREATE TABLE invoices(id INTEGER PRIMARY KEY, job_id INTEGER UNIQUE,invoice_number TEXT, invoice_date TEXT,customer_name TEXT,vat_rate REAL,total_cents INTEGER);
CREATE TABLE service_jobs(id INTEGER PRIMARY KEY,description TEXT);
CREATE TABLE parts_catalog(id INTEGER PRIMARY KEY,name TEXT);
CREATE TABLE service_job_items(id INTEGER PRIMARY KEY,job_id INTEGER,part_id INTEGER,qty INTEGER,unit_price_cents INTEGER,label TEXT);
INSERT INTO service_jobs VALUES(1,'Maintenance'),(2,'New work');
INSERT INTO parts_catalog VALUES(1,'Oil');
INSERT INTO service_job_items VALUES(1,1,1,2,25,NULL),(2,2,NULL,1,100,'Repair');
INSERT INTO invoices VALUES(1,1,'Ab-1',NULL,'Customer',21,999);
`);
migrateLedger(db);
migrateLedger(db);
assert.equal(
  JSON.parse(db.prepare("SELECT metadata FROM invoice_legacy").get().metadata)
    .total_cents,
  999,
);
const seller = {
  name: "Workshop",
  address: "Main street",
  kvk: "123",
  btw: "NL",
  logo: "old",
};
const draft = (id = 1) => preview(db, id, seller);
const issue = (id = 1, version = digest(draft(id))) =>
  postDocument(db, id, id, "invoice", seller, version);
assert.equal(documentFor(db, 1), null);
const first = draft();
assert.equal(first.total_cents, 50);
assert.equal(first.vat_cents, 11);
db.exec(
  "UPDATE invoices SET customer_name='Corrected'; INSERT INTO service_job_items VALUES(3,1,NULL,1,100,'Labor')",
);
assert.equal(issue(1, digest(first)), "stale");
assert.equal(draft().gross_cents, 182);
assert.equal(issue(), "ok");
const original = documentFor(db, 1);
assert.equal(original.customer_name, "Corrected");
assert.equal(original.items.length, 2);
assert.equal(original.seller_name, "Workshop");
assert.equal(original.invoice_number, "AB-1");
db.exec(
  "DELETE FROM service_job_items WHERE job_id=1; UPDATE parts_catalog SET name='Other'; UPDATE service_jobs SET description='Changed'",
);
seller.name = "New";
assert.deepEqual(documentFor(db, 1), original);
assert.equal(original.items[0].part_name, "Oil");
assert.equal(original.description, "Maintenance");
for (const sql of [
  "DELETE FROM invoices",
  "DELETE FROM service_jobs",
  "UPDATE invoices SET total_cents=0",
  "DELETE FROM invoice_documents",
  "UPDATE invoice_documents SET snapshot='{}'",
])
  assert.throws(() => db.exec(sql));
db.exec("INSERT INTO invoices VALUES(2,2,' ab-1 ',NULL,'Other',9,0)");
assert.equal(issue(2), "number");
const credit = () => postDocument(db, 1, 1, "credit", {}, digest(original));
assert.equal(credit(), "ok");
assert.equal(credit(), "state");
const correction = documentFor(db, 1, "credit");
assert.equal(correction.credited_number, original.invoice_number);
assert.equal(correction.items[0].unit_price_cents, -25);
assert.equal(correction.gross_cents, -182);
assert.equal(correction.vat_cents, -32);
assert.deepEqual(documentFor(db, 1), original);
assert.equal(issue(2), "number");
db.exec("UPDATE invoices SET invoice_number=NULL WHERE id=2");
assert.equal(issue(2), "ok");
assert.equal(
  new Set(db.prepare("SELECT number FROM invoice_documents").pluck().all())
    .size,
  3,
);
// Issue #109: the admin invoices page reads posted documents through this projection.
const listed = listPosted(db);
assert.equal(listed.length, 3);
const invoiceRow = listed.find((row) => row.job_id === 1 && row.kind === "invoice");
const creditRow = listed.find((row) => row.job_id === 1 && row.kind === "credit");
assert.ok(invoiceRow && creditRow);
// The draft was renamed to 'Corrected' before posting — the projection must mirror the snapshot.
assert.equal(invoiceRow.customer_name, "Corrected");
assert.ok(invoiceRow.gross_cents > 0);
assert.equal(creditRow.gross_cents, -182);
assert.ok(listed.every((row) => typeof row.posted_at === "number" && !!row.number));
const line = { qty: 1, unit_price_cents: 25 };
assert.equal(totals([line, line], 21).vat_cents, 11);
assert.equal(totals([line], 0).vat_cents, 0);
assert.equal(totals([line], 9).vat_cents, 2);
assert.throws(() => totals([line], 21.123));
assert.throws(() => totals([{ ...line, qty: Number.MAX_SAFE_INTEGER }], 21));
db.close();
console.log(
  "Invoice migration, draft, VAT, issue, reprint, protection, credit and listing passed",
);
