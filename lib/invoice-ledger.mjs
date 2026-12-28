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

/** Issue #109 (admin invoices page): a flat, read-only view over every posted document —
 *  invoices and credit notes across all jobs. Pure projection of the immutable snapshots;
 *  no workshop fields, no mutations. */
export function listPosted(db) {
  const rows = db
    .prepare(
      "SELECT job_id, kind, number, posted_at, snapshot FROM invoice_documents ORDER BY id DESC",
    )
    .all();
  return rows.map((row) => {
    const s = JSON.parse(row.snapshot);
    return {
      job_id: row.job_id,
      kind: row.kind,
      number: row.number,
      posted_at: row.posted_at,
      customer_name: s.customer_name ?? null,
      // Invoice mailing (2026-12-28): recipient frozen in the snapshot at posting time.
      customer_email: typeof s.customer_email === "string" && s.customer_email.trim() ? s.customer_email.trim() : null,
      invoice_date: s.invoice_date ?? null,
      gross_cents: typeof s.gross_cents === "number" ? s.gross_cents : 0,
      vat_cents: typeof s.vat_cents === "number" ? s.vat_cents : null,
      seller_name: s.seller_name ?? "",
    };
  });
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
export function postDocument(db, jobId, invoiceId, kind, seller, version, numberPrefix = "F-") {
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
          number = (credit ? "C-" : numberPrefix) + String(seq++).padStart(6, "0");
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

// The intermediate release wrote issued_snapshot even on installations that
// already had an empty ledger. Never rebuild these lines from current job data.
export function importIssuedInvoices(db) {
  const pending = db
    .prepare(
      `SELECT i.* FROM invoices i
 WHERE (i.issued_at IS NOT NULL OR i.issued_snapshot IS NOT NULL)
 AND NOT EXISTS (SELECT 1 FROM invoice_documents d WHERE d.job_id=i.job_id AND d.kind='invoice')`,
    )
    .all();
  if (!pending.length) return;
  const setting = (key) =>
    db
      .prepare("SELECT value FROM settings WHERE key=?")
      .get(key)
      ?.value?.trim();
  const insert = db.prepare(
    "INSERT INTO invoice_documents(job_id,kind,number,snapshot,posted_at) VALUES(?,'invoice',?,?,?)",
  );
  for (const row of pending) {
    const { issued_snapshot, issued_at, ...metadata } = row;
    const snap = JSON.parse(issued_snapshot || "null");
    if (
      !Array.isArray(snap?.items) ||
      ![snap.subtotal, snap.vatCents, snap.total].every(Number.isSafeInteger) ||
      snap.subtotal + snap.vatCents !== snap.total
    )
      throw Error("Invalid issued snapshot for invoice " + row.id);
    const number = row.invoice_number?.trim() || "#" + row.id;
    const document = {
      ...metadata,
      invoice_number: number,
      items: snap.items,
      total_cents: snap.subtotal,
      vat_rate: snap.vatRate,
      vat_cents: snap.vatCents,
      gross_cents: snap.total,
      invoice_date:
        row.invoice_date ||
        new Date(row.created_at * 1000).toISOString().slice(0, 10),
      seller_name: row.seller_name || setting("site_name") || null,
      seller_address:
        row.seller_address ||
        ["address_street", "address_zip", "address_city"]
          .map(setting)
          .filter(Boolean)
          .join(" "),
      kvk_number: row.kvk_number || setting("kvk_number") || null,
      btw_id: row.btw_id || setting("btw_id") || null,
      description:
        db
          .prepare("SELECT description FROM service_jobs WHERE id=?")
          .get(row.job_id)?.description || "",
      logo: null,
    };
    insert.run(
      row.job_id,
      canonical(number),
      JSON.stringify(document),
      issued_at ?? snap.issuedAt,
    );
  }
}
