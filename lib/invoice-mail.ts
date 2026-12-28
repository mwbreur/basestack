/**
 * Invoice mailing (owner request 2026-12-28) — one shared source of truth for everything
 * that mails a posted factuur, so the job page and /admin/invoices can never drift apart.
 *
 * Two transports:
 *   1. server-side send  — sendInvoiceEmail() over the SMTP config already stored for the
 *      newsletter (Admin ▸ Nieuwsbrief ▸ Nieuwsbrief-e-mail), same lib/mailer.ts core;
 *   2. mailto fallback   — invoiceMailtoHref() pre-fills the admin's own mail client.
 *      Kept for invoices that have no customer e-mail address on the (posted) snapshot.
 *
 * The address itself lives on invoices.customer_email and is frozen into the immutable
 * invoice_documents snapshot when the factuur is posted — re-sends always use the address
 * the document was issued with, never a later draft edit.
 */
import { t, type AdminLang } from "./admin-i18n";
import { fmtAmount } from "./format";
import { db } from "./db";
import { documentFor } from "./invoice-ledger.mjs"; // untyped ledger helper (JSDoc-free .mjs)
import { readSmtpConfig } from "./smtp-config";
import { isMailConfigured, gmailSend, type SendOptions, type SmtpConfig } from "./mailer";

/** Everything the templates need from a posted invoice. */
export interface InvoiceMailFields {
  customerName?: string | null;
  number: string;
  jobId: number | string;
  grossCents: number;
  sellerName?: string | null;
  /** Recipient address (snapshot's customer_email); empty ⇒ mailto fallback territory. */
  email?: string | null;
}

/** Fill the service.mailSubject / service.mailBody templates — the exact substitutions
 *  both pages used to inline (and could silently diverge on). Pure + language-aware. */
export function fillInvoiceMail(lang: AdminLang, f: InvoiceMailFields): { subject: string; text: string } {
  const customer = f.customerName?.trim() || t(lang, "service.mailCustomer");
  const seller = f.sellerName ?? "";
  return {
    subject: t(lang, "service.mailSubject").replace("{invoice}", f.number).replace("{seller}", seller),
    text: t(lang, "service.mailBody")
      .replace("{customer}", customer)
      .replace("{invoice}", f.number)
      .replace("{jobId}", String(f.jobId))
      .replace("{amount}", fmtAmount(f.grossCents))
      .replace("{seller}", seller),
  };
}

/** mailto: href with the same subject/body pre-fill (fallback when there is no address). */
export function invoiceMailtoHref(lang: AdminLang, f: InvoiceMailFields): string {
  const { subject, text } = fillInvoiceMail(lang, f);
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}

/** Project an invoice_documents snapshot row into mail fields. */
export function mailFieldsFromSnapshot(s: Record<string, unknown>, jobId: number | string): InvoiceMailFields {
  return {
    customerName: typeof s.customer_name === "string" ? s.customer_name : null,
    number: typeof s.invoice_number === "string" && s.invoice_number.trim() ? s.invoice_number.trim() : String(jobId),
    jobId,
    grossCents: typeof s.gross_cents === "number" ? s.gross_cents : 0,
    sellerName: typeof s.seller_name === "string" ? s.seller_name : null,
    email: typeof s.customer_email === "string" && s.customer_email.trim() ? s.customer_email.trim() : null,
  };
}

export type InvoiceSendResult =
  | { status: "sent"; to: string }
  | { status: "no-email" }   // snapshot carries no address → mailto fallback in the UI
  | { status: "no-smtp" };   // SMTP not configured under Admin ▸ Nieuwsbrief

/** Server-side send of a posted invoice. `send` is injectable for tests (fake transport);
 *  production callers leave it out and get gmailSend over the stored SMTP config. */
export async function sendInvoiceEmail(
  jobId: number,
  lang: AdminLang,
  opts?: { send?: (cfg: SmtpConfig, mail: SendOptions) => Promise<void> },
): Promise<InvoiceSendResult> {
  const row = documentFor(db, jobId, "invoice") as Record<string, unknown> | null;
  if (!row) return { status: "no-email" }; // nothing posted yet → the page only offers this for invoices
  const f = mailFieldsFromSnapshot(row, jobId);
  if (!f.email) return { status: "no-email" };
  const cfg = readSmtpConfig();
  if (!isMailConfigured(cfg)) return { status: "no-smtp" };
  const { subject, text } = fillInvoiceMail(lang, f);
  await (opts?.send ?? gmailSend)({ ...cfg, from: cfg.from || "Basestack" }, { to: f.email, subject, text });
  return { status: "sent", to: f.email };
}