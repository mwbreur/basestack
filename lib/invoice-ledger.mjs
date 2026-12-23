import { createHash } from "node:crypto";
export const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
// The existing invoices table holds editable inputs. A posted document is append-only.
export function migrateLedger(db) {
  db.transaction(() => {
    if (
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='invoice_documents'",
        )
        .get()
    )
      return;
    db.exec(`
 CREATE TABLE invoice_documents(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 job_id INTEGER NOT NULL REFERENCES service_jobs(id),
 kind TEXT NOT NULL CHECK(kind IN ('invoice','credit')),
 number TEXT NOT NULL UNIQUE,
 original_id INTEGER UNIQUE REFERENCES invoice_documents(id),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
 posted_at INTEGER NOT NULL DEFAULT (unixepoch()),
 UNIQUE(job_id,kind),
 CHECK((kind='invoice')=(original_id IS NULL))
 );
 CREATE TABLE invoice_legacy(invoice_id INTEGER PRIMARY KEY, number TEXT NOT NULL, metadata TEXT NOT NULL);
 CREATE TRIGGER document_update BEFORE UPDATE ON invoice_documents BEGIN SELECT RAISE(ABORT,'Immutable invoice'); END;
 CREATE TRIGGER document_delete BEFORE DELETE ON invoice_documents BEGIN SELECT RAISE(ABORT,'Immutable invoice'); END;
 CREATE TRIGGER locked_invoice BEFORE UPDATE ON invoices WHEN EXISTS(SELECT 1 FROM invoice_documents WHERE job_id=OLD.job_id)
 BEGIN SELECT RAISE(ABORT,'Issued invoice'); END;
 CREATE TRIGGER keep_invoice BEFORE DELETE ON invoices WHEN EXISTS(SELECT 1 FROM invoice_documents WHERE job_id=OLD.job_id)
 BEGIN SELECT RAISE(ABORT,'Issued invoice'); END;
 CREATE TRIGGER keep_job BEFORE DELETE ON service_jobs WHEN EXISTS(SELECT 1 FROM invoice_documents WHERE job_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'Issued invoice'); END;
 `);
    // Old rows carried no issuance flag or reliable lines. Archive their raw data and reserve their numbers.
    const archive = db.prepare("INSERT INTO invoice_legacy VALUES(?,?,?)");
    for (const row of db.prepare("SELECT * FROM invoices").all())
      archive.run(
        row.id,
        canonical(row.invoice_number || "#" + row.id),
        JSON.stringify(row),
      );
  }).immediate();
}
const canonical = (value) => value.trim().normalize("NFKC").toUpperCase();
export function totals(items, rate) {
  let net = 0n;
  for (const item of items) {
    const { qty, unit_price_cents: price } = item;
    if (
      !Number.isSafeInteger(qty) ||
      qty < 1 ||
      !Number.isSafeInteger(price) ||
      price < 0
    )
      throw Error("Invalid invoice line");
    net += BigInt(qty) * BigInt(price);
  }
  if (
    rate != null &&
    (!Number.isFinite(rate) ||
      rate < 0 ||
      rate > 100 ||
      !/^\d+(\.\d{1,2})?$/.test(String(rate)))
  )
    throw Error("Invalid VAT");
  // Exclusive prices. Round once, half up to whole cents on the invoice subtotal.
  const basisPoints = BigInt(Math.round((rate ?? 0) * 100));
  const tax = (net * basisPoints + 5000n) / 10000n;
  if (net + tax > BigInt(Number.MAX_SAFE_INTEGER))
    throw Error("Invoice exceeds supported range");
  return {
    total_cents: Number(net),
    vat_cents: rate == null ? null : Number(tax),
    gross_cents: Number(net + tax),
  };
}
export function documentFor(db, jobId, kind = "invoice") {
  const row = db
    .prepare("SELECT snapshot FROM invoice_documents WHERE job_id=? AND kind=?")
    .get(jobId, kind);
  return row ? JSON.parse(row.snapshot) : null;
}
export function preview(db, jobId, seller) {
  const draft = db.prepare("SELECT * FROM invoices WHERE job_id=?").get(jobId);
  if (!draft) return null;
  const job = db
    .prepare("SELECT description FROM service_jobs WHERE id=?")
    .get(jobId);
  if (!job) return null;
  const items = db
    .prepare(
      "SELECT i.*,p.name AS part_name FROM service_job_items i LEFT JOIN parts_catalog p ON p.id=i.part_id WHERE i.job_id=? ORDER BY i.id",
    )
    .all(jobId);
  return {
    ...draft,
    ...totals(items, draft.vat_rate),
    items,
    logo: seller.logo ?? null,
    description: job.description,
    seller_name: draft.seller_name?.trim() || seller.name,
    seller_address: draft.seller_address?.trim() || seller.address,
    kvk_number: draft.kvk_number?.trim() || seller.kvk,
    btw_id: draft.btw_id?.trim() || seller.btw,
  };
}
function today() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Amsterdam",
  }).format(new Date());
}
export function postDocument(db, jobId, invoiceId, kind, seller, version) {
  return db
    .transaction(() => {
      const original = db
        .prepare(
          "SELECT id,snapshot FROM invoice_documents WHERE job_id=? AND kind='invoice'",
        )
        .get(jobId);
      const credit = kind === "credit";
      if (
        (!credit && kind !== "invoice") ||
        credit !== !!original ||
        documentFor(db, jobId, kind)
      )
        return "state";
      const data = credit
        ? JSON.parse(original.snapshot)
        : preview(db, jobId, seller);
      if (!data || data.id !== invoiceId || !data.items.length) return "draft";
      if (digest(data) !== version) return "stale";
      const reserved = (n) =>
        db
          .prepare(
            "SELECT 1 FROM invoice_documents WHERE number=? UNION ALL SELECT 1 FROM invoice_legacy WHERE number=? AND invoice_id<>?",
          )
          .get(n, n, credit ? -1 : invoiceId);
      let number = credit ? "" : canonical(data.invoice_number || "");
      if (!number) {
        let seq = db
          .prepare("SELECT coalesce(max(id),0)+1 AS n FROM invoice_documents")
          .get().n;
        do {
          number = (credit ? "C-" : "F-") + String(seq++).padStart(6, "0");
        } while (reserved(number));
      } else if (reserved(number)) return "number";
      if (credit) {
        data.credited_number = data.invoice_number;
        data.invoice_date = today();
        data.items = data.items.map((item) => ({
          ...item,
          unit_price_cents: -item.unit_price_cents,
        }));
        for (const key of ["total_cents", "vat_cents", "gross_cents"])
          if (data[key] != null) data[key] *= -1;
      } else {
        data.invoice_date = data.invoice_date || today();
        db.prepare(
          "UPDATE invoices SET invoice_number=?,invoice_date=?,total_cents=? WHERE id=?",
        ).run(number, data.invoice_date, data.total_cents, invoiceId);
      }
      data.invoice_number = number;
      db.prepare(
        "INSERT INTO invoice_documents(job_id,kind,number,original_id,snapshot) VALUES(?,?,?,?,?)",
      ).run(jobId, kind, number, original?.id ?? null, JSON.stringify(data));
      return "ok";
    })
    .immediate();
}
