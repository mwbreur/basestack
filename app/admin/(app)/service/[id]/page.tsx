import Link from "next/link";
import { notFound } from "next/navigation";
import { getServiceJob, listJobItems, listCatalog, getInvoiceForJob, jobTotalCents, listBikes } from "@/lib/db";
import { ConfirmForm } from "@/components/ConfirmForm";
import { PopupLink } from "@/components/PopupLink";
import { absPath } from "@/lib/absPath";
import { addPartItemAction, addLaborItemAction, deleteJobItemAction, saveInvoiceAction, issueInvoiceAction, deleteInvoiceAction, deleteServiceJobAction } from "../actions";
import { site } from "@/lib/site";

export const metadata = { title: "Service object — admin" };

const euro = (cents: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);
const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "2-digit" });
/** Local-today as YYYY-MM-DD — pre-fill for the factuurdatum date input. */
const todayISO = () => new Date().toLocaleDateString("en-CA");
const inp = "w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none";

export default async function ServiceJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isFinite(jobId)) notFound();
  const job = getServiceJob(jobId);
  if (!job) notFound();

  const invoice = getInvoiceForJob(jobId);
  // Issue #21: once issued, the frozen snapshot is authoritative — later edits to the job's
  // line items or totals can no longer change what this page shows. Drafts follow live rows.
  let snap: { items?: any[]; subtotal?: number; vatCents?: number; total?: number } | null = null;
  try { if (invoice?.issued_snapshot) snap = JSON.parse(invoice.issued_snapshot); } catch { snap = null; }
  const items = snap && Array.isArray(snap.items) ? snap.items : listJobItems(jobId);
  const catalog = listCatalog();
  const liveTotal = snap && typeof snap.subtotal === "number" ? snap.subtotal : jobTotalCents(jobId);
  const vatCents = snap && typeof snap.vatCents === "number" ? snap.vatCents : (invoice && invoice.vat_rate != null ? Math.round((liveTotal * invoice.vat_rate) / 100) : null);
  const factuurLabel = invoice ? (invoice.invoice_number?.trim() || `#${invoice.id}`) : "";
  const total = snap && typeof snap.total === "number" ? snap.total : jobTotalCents(jobId);
  const bikes = listBikes();
  const bike = job.bike_id ? bikes.find((b) => b.id === job.bike_id) : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/service" className="text-xs text-body hover:text-volt transition-colors">← Service</Link>
        <h1 className="font-display text-xl md:text-2xl font-bold">Service object #{job.id}</h1>
      </div>

      {/* header info */}
      <div className="rounded-xl border border-edge bg-panel/60 p-4 text-sm space-y-1">
        <div><span className="text-body">Motor:</span> <span className="text-white">{bike ? `${bike.make} ${bike.model} (${bike.year})` : "geen koppeling"}</span></div>
        <div><span className="text-body"> Klant:</span> <span className="text-white">{job.customer_name?.trim() || <span className="italic text-body/70">anoniem (niemand)</span>}</span></div>
        {job.description && <div><span className="text-body">Opdracht:</span> <span className="text-white whitespace-pre-wrap">{job.description}</span></div>}
        <div className="text-xs text-body/60">Aangemaakt: {fmtDate(job.created_at)}</div>
      </div>

      {/* items */}
      <section className="space-y-2">
        <h2 className="font-display font-semibold text-white text-sm">Werkzaamheden & onderdelen</h2>
        {items.length === 0 && <p className="text-xs text-body">Nog geen regels — voeg hieronder onderdelen of arbeid toe.</p>}
        <ul className="space-y-1.5">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-2 text-xs bg-panel/60 border border-edge rounded-lg px-3 py-2">
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${it.kind === "part" ? "bg-sky-500/15 text-sky-300" : "bg-amber-500/15 text-amber-300"}`}>
                {it.kind === "part" ? "Onderdeel" : "Arbeid"}
              </span>
              <span className="text-white flex-1 min-w-0 truncate">
                {it.kind === "part" ? `${it.part_name ?? `#${it.part_id}`} × ${it.qty}` : it.label}
              </span>
              <span className="text-body whitespace-nowrap">{euro(it.kind === "part" ? (it.unit_price_cents * it.qty) : it.unit_price_cents)}</span>
              <form action={deleteJobItemAction} className="shrink-0">
                <input type="hidden" name="job_id" value={jobId} />
                <input type="hidden" name="item_id" value={it.id} />
                <button type="submit" className="text-red-300/70 hover:text-red-300 transition-colors">Verwijderen</button>
              </form>
            </li>
          ))}
        </ul>
        <div className="text-right text-sm font-semibold text-volt">Totaal: {euro(total)}</div>
      </section>

      {/* add forms */}
      <div className="grid md:grid-cols-2 gap-3">
        <form action={addPartItemAction} className="rounded-xl border border-edge bg-panel p-4 space-y-2">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="text-xs font-semibold text-white">Onderdeel uit catalogus</div>
          <select name="part_id" required className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
            <option value="">— kies onderdeel —</option>
            {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} — {euro(c.price_cents)}</option>)}
          </select>
          <div className="flex gap-2">
            <input name="qty" type="number" min={1} defaultValue={1} className="w-20 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none" />
            <button type="submit" className="flex-1 px-3 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">Toevoegen</button>
          </div>
        </form>
        <form action={addLaborItemAction} className="rounded-xl border border-edge bg-panel p-4 space-y-2">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="text-xs font-semibold text-white">Arbeidsloon</div>
          <input name="label" placeholder="Beschrijving (bv. URK APK keuring)" required maxLength={200}
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
          <div className="flex gap-2">
            <input name="cost" type="number" step="0.01" min="0" placeholder="Kosten (€)" required
              className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">Toevoegen</button>
          </div>
        </form>
      </div>

      {/* factuur module — alle wettelijk verplichte velden bewerkbaar */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display font-semibold text-white text-sm">Factuur</h2>
          {invoice && (
            <div className="ms-auto flex flex-wrap gap-2">
              <PopupLink href={absPath(`/admin/service/${jobId}/factuur`)} className="px-4 py-2 rounded-lg bg-panel border border-edge text-white text-xs hover:border-volt/60 transition-colors">🖨 Printen</PopupLink>
              <a href={`mailto:?subject=${encodeURIComponent(`Factuur ${factuurLabel} — MotoSchurink`)}&body=${encodeURIComponent(`Beste ${invoice.customer_name?.trim() || "klant"},\n\nHierbij de factuur ${factuurLabel} voor service object #${jobId}: ${euro(liveTotal)}.\n\nMet vriendelijke groet,\nMotoSchurink`)}`}
                className="px-4 py-2 rounded-lg bg-panel border border-edge text-white text-xs hover:border-volt/60 transition-colors">✉ Mailen</a>
              {invoice.issued_at ? (
                <span className="self-center text-xs font-semibold text-volt" title="Na uitgifte is de factuur vergrendeld; voor wijzigingen delete en opnieuw aanmaken.">Uitgegeven ✓</span>
              ) : (
                <form action={issueInvoiceAction as never}>
                  <input type="hidden" name="job_id" value={jobId} />
                  <button type="submit" className="px-3 py-1.5 rounded-lg border border-volt/30 text-volt text-xs hover:bg-volt/10 transition-colors">Uitgeven</button>
                </form>
              )}
              <ConfirmForm action={deleteInvoiceAction as never} confirmMsg={`Factuur ${factuurLabel} verwijderen?`} className="ms-auto">
                <input type="hidden" name="job_id" value={jobId} />
                <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">Verwijderen</button>
              </ConfirmForm>
            </div>
          )}
        </div>
        {invoice ? (
          <div className="rounded-xl border border-volt/30 bg-volt/5 p-3 text-xs text-body">
            Factuur <span className="text-white font-semibold">{factuurLabel}</span> — klant:{" "}
            <span className="text-white">{invoice.customer_name?.trim() || "anoniem"}</span>
            {invoice.customer_address?.trim() ? <> · adres: <span className="text-white">{invoice.customer_address}</span></> : ""} ·{" "}
            {vatCents != null
              ? <>subtl. <span className="text-white">{euro(liveTotal)}</span> + btw {invoice.vat_rate}% (<span className="text-white">{euro(vatCents)}</span>) = totaal <span className="text-volt font-semibold">{euro(liveTotal + vatCents)}</span></>
              : <>totaal <span className="text-volt font-semibold">{euro(liveTotal)}</span> (nog geen btw-tarief)</>}
          </div>
        ) : (
          <p className="text-xs text-body">Nog geen factuur — vul hieronder de verplichte gegevens in en genereer; alles blijft daarna bewerkbaar.</p>
        )}
        {!invoice?.issued_at ? (
        <form action={saveInvoiceAction} className="rounded-xl border border-edge bg-panel/40 p-4 space-y-3">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="grid gap-2 md:grid-cols-2">
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Klantnaam</span>
              <input name="customer_name" defaultValue={invoice?.customer_name ?? job.customer_name ?? ""} placeholder="Volledige naam (geen postbus)" maxLength={120} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Klantadres</span>
              <input name="customer_address" defaultValue={invoice?.customer_address ?? ""} placeholder="Straat + huisnummer, postcode en plaats (geen postbus)" maxLength={200} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Factuurnummer</span>
              <input name="invoice_number" defaultValue={invoice?.invoice_number ?? ""} placeholder={`uniek opeenvolgend nummer (leeg = #${jobId})`} maxLength={40} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Factuurdatum</span>
              <input name="invoice_date" type="date" defaultValue={invoice?.invoice_date ?? todayISO()} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Leveringsdatum / diensttijdvak</span>
              <input name="delivery_text" defaultValue={invoice?.delivery_text ?? ""} placeholder="bv. 12-03-2026, of 'maart 2026' voor een tijdvak" maxLength={120} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">BTW-tarief (%)</span>
                <select name="vat_rate" defaultValue={String(invoice?.vat_rate ?? 21)} className={inp}>
                <option value="21">21% (standaard)</option>
                <option value="9">9%</option>
                <option value="0">0%</option>
              </select></label>
          </div>
          <div className="grid gap-2 md:grid-cols-4">
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Jouw bedrijfsnaam</span>
              <input name="seller_name" defaultValue={invoice?.seller_name ?? site.name} maxLength={120} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Vestigingsadres</span>
              <input name="seller_address" defaultValue={invoice?.seller_address ?? `${site.address.street}, ${site.address.zip} ${site.address.city}`} maxLength={200} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">KvK-nummer</span>
              <input name="kvk_number" defaultValue={invoice?.kvk_number ?? site.kvk} maxLength={40} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">BTW-identificatienummer</span>
              <input name="btw_id" defaultValue={invoice?.btw_id ?? site.btw} maxLength={60} className={inp} /></label>
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">IBAN</span>
              <input name="iban" defaultValue={invoice?.iban ?? ""} placeholder="NL00 BANK 0000 0000 00" maxLength={40} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Betaaltermijn</span>
              <input name="payment_terms" defaultValue={invoice?.payment_terms ?? ""} placeholder="bv. 14 dagen, contant bij levering…" maxLength={120} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Referentie / inkoopnummer</span>
              <input name="reference" defaultValue={invoice?.reference ?? ""} placeholder="optioneel — als de klant daarom vraagt" maxLength={120} className={inp} /></label>
          </div>
          <button type="submit" className="px-5 py-2 rounded-lg bg-volt hover:bg-volt-dim text-white text-sm font-semibold transition-colors w-fit">
            {invoice ? "Factuur opslaan" : "Genereer factuur"}
          </button>
        </form>
        ) : (
          <p className="text-xs text-body/60 italic px-1">Deze factuur is uitgegeven — de regels zijn vergrendeld. Verwijder de factuur om hem opnieuw te openen.</p>
        )}
      </section>

      {/* delete job */}
      <div className="pt-2 border-t border-edge/60">
        <ConfirmForm action={deleteServiceJobAction as never} confirmMsg={`Service object #${job.id} incl. eventuele factuur verwijderen?`}>
          <input type="hidden" name="id" value={jobId} />
          <button type="submit" className="px-4 py-2 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">Service object verwijderen</button>
        </ConfirmForm>
      </div>
    </div>
  );
}
