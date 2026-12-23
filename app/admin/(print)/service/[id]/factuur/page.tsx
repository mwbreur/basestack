import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServiceJob, getSetting, jobTotalCents, listJobItems, getInvoiceForJob, type InvoiceRow } from "@/lib/db";
import { PrintButton } from "@/components/PrintButton";
import { mediaUrl } from "@/lib/urls";
import { absPath } from "@/lib/absPath";
import { currentUser } from "@/lib/auth";
import { site } from "@/lib/site";

const euro = (cents: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);

/** Factuurdatum: the entered date when set, else the generation time. */
const invoiceDate = (inv: Pick<InvoiceRow, "invoice_date" | "created_at">): string => {
  const raw = inv.invoice_date?.trim();
  const d = raw ? new Date(`${raw}T00:00:00`) : new Date(inv.created_at * 1000);
  return Number.isNaN(d.getTime())
    ? new Date(inv.created_at * 1000).toLocaleDateString("nl-NL", { day: "2-digit", month: "long", year: "numeric" })
    : d.toLocaleDateString("nl-NL", { day: "2-digit", month: "long", year: "numeric" });
};

/** Printable factuur — one clean page, admin chrome hidden via @media print.
 *  Renders every wettelijk verplicht veld (nr., datum, klant, levering, btw-breakdown,
 *  verkoper, betaling) met fallbacks op site.ts / #id zodat niets ontbreekt. */
export default async function FactuurPage({ params }: { params: Promise<{ id: string }> }) {
  // Standalone route (outside the protected admin shell) — enforce the session here so the
  // clean print pop-up is never reachable without logging in.
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isFinite(jobId)) notFound();
  const job = getServiceJob(jobId);
  if (!job) notFound();
  const invoice = getInvoiceForJob(jobId);
  if (!invoice) notFound(); // no factuur yet — the job page offers generation

  // Issue #21: an issued factuur renders from its frozen snapshot (items + totals below);
  // drafts follow the job's live line rows. Later edits can never change a printed factuur.
  let snap: { items?: any[]; subtotal?: number; vatCents?: number } | null = null;
  try { if (invoice?.issued_snapshot) snap = JSON.parse(invoice.issued_snapshot); } catch { snap = null; }
  const items = snap && Array.isArray(snap.items) ? snap.items : listJobItems(jobId);
  // Brand logo on the invoice follows Website-instellingen → Huisstijl, exactly like the site nav:
  // an uploaded file wins, otherwise fall back to public/logo.jpeg so the factuur is never text-only.
  const logoRel = getSetting("brand_logo");
  const logoSrc = logoRel ? mediaUrl(logoRel) : absPath("/logo.jpeg");
  const sellerName = invoice.seller_name?.trim() || site.name;
  const sellerAddress = invoice.seller_address?.trim() || `${site.address.street} ${site.address.zip} ${site.address.city}`;
  const kvk = invoice.kvk_number?.trim() || (site.kvk ? String(site.kvk) : "");
  const btwId = invoice.btw_id?.trim() || (site.btw ? String(site.btw) : "");
  // Totals: the frozen snapshot wins when issued (issue #21); drafts compute live from the job.
  const liveTotal = snap && typeof snap.subtotal === "number" ? snap.subtotal : jobTotalCents(jobId);
  const vatCents = snap && typeof snap.vatCents === "number" ? snap.vatCents : (invoice.vat_rate != null ? Math.round((liveTotal * invoice.vat_rate) / 100) : null);

  return (
    <div className="space-y-4">
      <div className="no-print flex gap-2">
        <PrintButton />
        <Link href={`/admin/service/${jobId}`} className="px-4 py-2 rounded-lg border border-edge text-body text-sm hover:text-white transition-colors">← Terug</Link>
      </div>

      <div className="bg-white text-black rounded-xl p-8 max-w-2xl mx-auto shadow-lg print:shadow-none print:rounded-none">
        {/* Verkoper + factuurkenmerken */}
        <div className="flex justify-between items-start mb-8">
          <div className="text-sm">
            <img src={logoSrc} alt="" className="h-16 w-auto max-w-[240px] object-contain mb-2" />
            <div className="text-xl font-black">{sellerName === site.name ? <>Moto<span className="text-emerald-600">Schurink</span></> : sellerName}</div>
            <div className="text-xs text-gray-600 mt-1">{sellerAddress}</div>
            {kvk && <div className="text-xs text-gray-500 mt-0.5">KvK: {kvk}</div>}
            {btwId && <div className="text-xs text-gray-500 mt-0.5">BTW-id: {btwId}</div>}
          </div>
          <div className="text-right text-xs text-gray-600">
            <div className="text-black font-semibold">Factuur {invoice.invoice_number?.trim() || `#${invoice.id}`}</div>
            <div className="mt-1">Datum: {invoiceDate(invoice)}</div>
          </div>
        </div>

        {/* Klantgegevens */}
        <div className="mb-6 text-sm">
          <div className="text-gray-600 text-xs uppercase tracking-wide">Factuur aan</div>
          <div className="font-semibold">{invoice.customer_name?.trim() || "Anoniem"}</div>
          {invoice.customer_address?.trim() && <div className="text-gray-700">{invoice.customer_address}</div>}
        </div>

        {/* Levering */}
        {invoice.delivery_text?.trim() && (
          <div className="mb-4 text-sm">
            <span className="text-gray-600 text-xs uppercase tracking-wide">Levering / diensttijdvak:</span>{" "}
            <span className="font-medium">{invoice.delivery_text}</span>
          </div>
        )}

        {job.description && (
          <div className="mb-4 text-sm"><span className="text-gray-600 text-xs uppercase tracking-wide">Opdracht:</span><p className="mt-0.5 whitespace-pre-wrap">{job.description}</p></div>
        )}

        {/* Accountability — omschrijving + omvang */}
        <table className="w-full text-sm mb-6">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-600 border-b border-gray-300">
              <th className="py-2">Omschrijving</th><th className="py-2 text-right">Aantal</th><th className="py-2 text-right">Bedrag</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-gray-100">
                <td className="py-2">{it.kind === "part" ? ` Onderdeel: ${it.part_name ?? `#${it.part_id}`}` : `Arbeid: ${it.label}`}</td>
                <td className="py-2 text-right">{it.kind === "part" ? `× ${it.qty}` : "1"}</td>
                <td className="py-2 text-right whitespace-nowrap">{euro(it.kind === "part" ? it.unit_price_cents * it.qty : it.unit_price_cents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="text-xs text-gray-600">
              <td className="pt-2" colSpan={2}>Subtotaal excl. btw</td>
              <td className="pt-2 text-right whitespace-nowrap">{euro(liveTotal)}</td>
            </tr>
            {vatCents != null && invoice.vat_rate != null && (
              <>
                <tr className="text-xs text-gray-600">
                  <td colSpan={2}>BTW ({invoice.vat_rate}%)</td>
                  <td className="text-right whitespace-nowrap">{euro(vatCents)}</td>
                </tr>
                <tr className="font-bold text-base">
                  <td className="pt-1" colSpan={2}>Totaal incl. btw</td>
                  <td className="pt-1 text-right whitespace-nowrap">{euro(liveTotal + vatCents)}</td>
                </tr>
              </>
            )}
            {vatCents == null && (
              <tr className="font-bold text-base">
                <td className="pt-3" colSpan={2}>Totaal</td>
                <td className="pt-3 text-right whitespace-nowrap">{euro(liveTotal)}</td>
              </tr>
            )}
          </tfoot>
        </table>

        {/* Betaling & referentie */}
        <div className="text-xs text-gray-500 border-t border-gray-200 pt-4 space-y-0.5">
          {invoice.iban?.trim() && (
            <div>IBAN: <span className="text-black font-medium">{invoice.iban}</span>{invoice.payment_terms?.trim() ? ` · betaaltermijn: ${invoice.payment_terms}` : ""}</div>
          )}
          {!invoice.iban?.trim() && invoice.payment_terms?.trim() && <div>Betaaltermijn: {invoice.payment_terms}</div>}
          {invoice.reference?.trim() && <div>Referentie / inkoopnummer: {invoice.reference}</div>}
          <div className="pt-1">Bedankt voor uw vertrouwen!</div>
        </div>
      </div>
    </div>
  );
}