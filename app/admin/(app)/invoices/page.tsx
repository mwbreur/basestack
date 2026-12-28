import { requireAreaPage } from "@/lib/auth"; // Issue #109: page-level area guard — the 'invoices' area finally has a page of its own, so sales can run the invoice workflow without workshop access.
import { db, getAdminLang } from "@/lib/db";
import { listPosted } from "@/lib/invoice-ledger.mjs";
import { fmtAmount } from "@/lib/format";
import { t } from "@/lib/admin-i18n";
import { absPath } from "@/lib/absPath";
import { PopupLink } from "@/components/PopupLink";
import { EmptyState } from "@/components/ui";
import { invoiceMailtoHref } from "@/lib/invoice-mail"; // shared mail-compose — same templates as the job page
import { isMailConfigured } from "@/lib/mailer";
import { readSmtpConfig } from "@/lib/smtp-config";
import { sendInvoiceEmailAction } from "./actions";

/** Shape returned by listPosted() (lib/invoice-ledger.mjs is untyped JS). */
type PostedRow = {
  job_id: number;
  kind: string;
  number: string;
  posted_at: number;
  customer_name: string | null;
  customer_email: string | null;
  invoice_date: string | null;
  gross_cents: number;
  vat_cents: number | null;
  seller_name: string;
};

export const metadata = { title: "Facturen — admin" };

const fmtDate = (raw?: string | null) => {
  if (!raw) return "—";
  const d = new Date(`${raw}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? raw
    : d.toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const btnCls =
  "px-3 py-1.5 rounded-lg bg-panel border border-edge text-white text-xs hover:border-volt/60 transition-colors";

/** Issue #109 (owner decision, model 1): read-only invoice overview — issued invoices and credit
 *  notes with print and mail. Financial/customer fields only; no workshop data, no mutations
 *  beyond sending e-mail (issuing/crediting/deleting stays on the job page behind the same area).
 *
 * Invoice mailing (owner request 2026-12-28): when SMTP is configured (Admin ▸ Nieuwsbrief ▸
 * Nieuwsbrief-e-mail) and the posted snapshot carries a customer e-mail address, "Mailen" sends
 * server-side via lib/mailer.ts. Otherwise it falls back to the mailto pre-fill of the admin's
 * own mail client — exactly the old behaviour, now shared through lib/invoice-mail.ts. */
export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; mail?: string; to?: string; err?: string }>;
}) {
  const { username } = await requireAreaPage("invoices");
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const query = await searchParams;
  const q = (query.q ?? "").trim();
  const smtpReady = isMailConfigured(readSmtpConfig());
  const all: PostedRow[] = listPosted(db);
  const visible = q
    ? all.filter((r) => `${r.customer_name ?? ""} ${r.customer_email ?? ""} ${r.number}`.toLowerCase().includes(q.toLowerCase()))
    : all;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display font-bold text-white text-lg">{t(lang, "invoices.title")}</h1>
        <form method="GET" className="ms-auto">
          <input name="q" defaultValue={q} placeholder={t(lang, "invoices.searchPlaceholder")} className="px-3 py-2 rounded-lg border border-edge bg-ink text-sm w-64" />
        </form>
      </div>

      {/* send-result banners (redirect query params from sendInvoiceEmailAction) */}
      {query.mail === "sent" && query.to && (
        <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          {t(lang, "invoices.mailSent").replace("{email}", query.to)}
        </p>
      )}
      {query.err && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {/* t() falls through unknown keys, so a raw SMTP error message renders as-is */}
          {t(lang, query.err)}
        </p>
      )}
      {!smtpReady && (
        <p className="text-xs text-body/60">{t(lang, "invoices.smtpHint")}</p>
      )}

      {visible.length === 0 ? (
        <EmptyState
          title={q ? t(lang, "invoices.noResults") : t(lang, "invoices.none")}
          hint={q ? t(lang, "service.searchHint") : t(lang, "invoices.noneHint")}
        />
      ) : (
        <div className="rounded-xl border border-edge overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-body/70 border-b border-edge">
                <th className="px-3 py-2 font-medium">{t(lang, "invoices.thKind")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "invoices.thNumber")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "invoices.thCustomer")}</th>
                <th className="px-3 py-2 font-medium">{t(lang, "invoices.thDate")}</th>
                <th className="px-3 py-2 font-medium text-right">{t(lang, "invoices.thTotal")}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={`${row.job_id}-${row.kind}`} className="border-b border-edge/50 last:border-0">
                  <td className={`px-3 py-2 ${row.kind === "credit" ? "text-red-300" : "text-volt"}`}>
                    {row.kind === "credit" ? t(lang, "invoices.kindCredit") : t(lang, "invoices.kindInvoice")}
                  </td>
                  <td className="px-3 py-2 text-white">{row.number}</td>
                  <td className="px-3 py-2 text-body">
                    {row.customer_name?.trim() || "—"}
                    {row.customer_email && <span className="block text-xs text-body/60">{row.customer_email}</span>}
                  </td>
                  <td className="px-3 py-2 text-body">{fmtDate(row.invoice_date)}</td>
                  <td className="px-3 py-2 text-right text-white">{fmtAmount(row.gross_cents)}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-2 justify-end">
                      <PopupLink
                        href={absPath(`/admin/service/${row.job_id}/factuur${row.kind === "credit" ? "?credit=1" : ""}`)}
                        className={btnCls}
                      >
                        {t(lang, "service.printButton")}
                      </PopupLink>
                      {/* Issued invoices only — a credit note is never emailed on its own
                          (same rule as the service page). Server-side send when the snapshot has
                          an address AND SMTP is configured; mailto pre-fill otherwise. */}
                      {row.kind === "invoice" && smtpReady && row.customer_email ? (
                        <form action={sendInvoiceEmailAction}>
                          <input type="hidden" name="job_id" value={row.job_id} />
                          <button type="submit" className={btnCls}>{t(lang, "invoices.serverSendButton")}</button>
                        </form>
                      ) : (
                        row.kind === "invoice" && (
                          <a href={invoiceMailtoHref(lang, { customerName: row.customer_name, number: row.number, jobId: row.job_id, grossCents: row.gross_cents, sellerName: row.seller_name })} className={btnCls}>
                            {t(lang, "service.mailButton")}
                          </a>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}