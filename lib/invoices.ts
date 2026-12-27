import fs from "node:fs";
import { resolveUpload } from "./uploads";
import { getSetting } from "./db";
import { resolveInvoicePrefix } from "./invoice-defaults";
import { db, adjustCatalogStockForJob, type InvoiceRow, type ServiceJobItem } from "./db";
import { site } from "./site";
import {
  documentFor,
  preview,
  postDocument,
  digest,
} from "./invoice-ledger.mjs";

type InvoiceView = InvoiceRow & {
  logo: string | null;
  items: ServiceJobItem[];
  description: string;
  gross_cents: number;
  vat_cents: number | null;
  credited_number?: string;
};
function logo() {
  const rel = getSetting("brand_logo");
  const path = rel && rel.endsWith(".webp") ? resolveUpload(rel) : null;
  try {
    return (
      "data:image/" +
      (path ? "webp" : "jpeg") +
      ";base64," +
      fs.readFileSync(path || "public/logo.jpeg").toString("base64")
    );
  } catch {
    return null;
  }
}
const seller = () => ({
  logo: logo(),
  name: site.name,
  address: [site.address.street, site.address.zip, site.address.city].join(" "),
  kvk: site.kvk,
  btw: site.btw,
});
export function readInvoice(jobId: number, credit = false) {
  return db.transaction(() => {
    const posted = documentFor(
      db,
      jobId,
      credit ? "credit" : "invoice",
    ) as InvoiceView | null;
    const invoice =
      posted ??
      (credit ? null : (preview(db, jobId, seller()) as InvoiceView | null));
    const legacy =
      invoice &&
      !posted &&
      !!db
        .prepare("SELECT 1 FROM invoice_legacy WHERE invoice_id=?")
        .get(invoice.id);
    return {
      invoice,
      issued: !!posted,
      legacy,
      version: invoice ? digest(invoice) : "",
    };
  })();
}
export function post(
  jobId: number,
  id: number,
  credit: boolean,
  version: string,
) {
  return db
    .transaction(() => {
      const result = postDocument(
        db,
        jobId,
        id,
        credit ? "credit" : "invoice",
        credit ? {} : seller(),
        version,
        resolveInvoicePrefix(),
      );
      // A stock movement is a consequence of a newly posted document, not of an
      // attempted post. postDocument returns state/draft/stale/number for rejected
      // attempts; moving stock for those results made retries deduct/restore twice.
      // Keep the ledger write and the one corresponding stock movement atomic.
      if (result === "ok") adjustCatalogStockForJob(jobId, credit);
      return result;
    })
    .immediate();
}
