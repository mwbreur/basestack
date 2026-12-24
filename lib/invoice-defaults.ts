/**
 * Issue #23 §3 — consumers of the business-defaults settings written by
 * saveBusinessDefaultsAction (app/admin/(app)/settings/actions.ts). The contract lives
 * in that action's doc comment; this module is its single implementation so the invoice
 * form, issuance and tests can never drift apart from what the settings UI promises.
 * Reads are per-call like lib/modules.ts / lib/format.ts: a settings change applies on
 * the very next request without a restart.
 */
import { getSetting } from "./db";

const VAT_RE = /^\d{1,3}(\.\d{1,2})?$/;

/** Default VAT rate for invoice forms; falls back to 21 when unset/invalid (contract: `else 21`). */
export function resolveVatRate(): number {
  const v = getSetting("default_vat_rate");
  return v && VAT_RE.test(v) && Number(v) <= 100 ? Number(v) : 21;
}

/** Prefix prepended to auto-generated invoice numbers at issuance (credits always keep "C-"). */
export function resolveInvoicePrefix(): string {
  return (getSetting("invoice_number_prefix") ?? "").trim() || "F-";
}

/** Payment terms prefill for the invoice form, e.g. "14 dagen"; null when unset/invalid. */
export function resolveDefaultPaymentTerms(): string | null {
  const t = getSetting("default_payment_terms");
  return ["14", "30", "60"].includes(t ?? "") ? `${t} dagen` : null;
}
