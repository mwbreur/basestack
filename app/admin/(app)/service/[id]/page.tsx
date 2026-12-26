import {readInvoice} from "@/lib/invoices";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import {resolveVatRate, resolveDefaultPaymentTerms} from "@/lib/invoice-defaults";
import { fmtAmount } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServiceJob, listJobItems, listCatalog, jobTotalCents, listBikes, listJobTemplates, listJobStatuses, listStatusTransitions, listJobFieldDefs, getJobFieldValues } from "@/lib/db";
import { ConfirmForm } from "@/components/ConfirmForm";
import { PopupLink } from "@/components/PopupLink";
import { absPath } from "@/lib/absPath";
import { addPartItemAction, addLaborItemAction, deleteJobItemAction, postInvoiceAction, saveInvoiceAction, deleteInvoiceAction, deleteServiceJobAction, applyTemplateToJobAction, setJobStatusAction, saveJobFieldValuesAction } from "../actions";
import { site } from "@/lib/site";

export const metadata = { title: "Service object — admin" };

const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "2-digit" });
/** Local-today as YYYY-MM-DD — pre-fill for the factuurdatum date input. */
const todayISO = () => new Date().toLocaleDateString("en-CA");
const inp = "w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none";

export default async function ServiceJobPage({ params,searchParams }: {searchParams:Promise<{posting?:string}>, params: Promise<{ id: string }> }) {
  await requireAreaPage("jobs"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isFinite(jobId)) notFound();
  const job = getServiceJob(jobId);
  if (!job) notFound();

  const items = listJobItems(jobId);
  const catalog = listCatalog();
  const templates = listJobTemplates(); // Issue #23 §2: reusable job templates
  // Issue #23 §4: configurable workflow status — the card only renders when at least one
  // status is configured; offers exactly the transitions the admin configured (or all
  // others when none are defined for the current status).
  const statuses = listJobStatuses();
  const currentStatusId = job.status ?? null;
  const currentStatusName = statuses.find((s) => s.id === currentStatusId)?.name ?? null;
  const edges = currentStatusId !== null ? listStatusTransitions(currentStatusId) : [];
  const allowedTransitions = statuses.filter((s) => s.id !== currentStatusId && (edges.length === 0 || edges.includes(s.id)));
  const {invoice,issued,version,legacy}=readInvoice(jobId)
  const credit=issued?readInvoice(jobId,true).invoice:null
  const posting=(await searchParams).posting
  const vatCents=invoice?.vat_cents
  const net=invoice?.total_cents??0
  const factuurLabel = invoice ? (invoice.invoice_number?.trim() || `#${invoice.id}`) : "";
  const total = jobTotalCents(jobId);
  const bikes = listBikes();
  const bike = job.bike_id ? bikes.find((b) => b.id === job.bike_id) : undefined;
  // Issue #23 §2 tail: optional custom fields on job records — the card renders only when
  // definitions exist (zero-config default keeps existing jobs untouched).
  const fieldDefs = listJobFieldDefs().map((d) => ({ ...d, required: d.required === 1 })); // store stores 0/1; the DOM boolean wants a real bool
  const fieldValues = getJobFieldValues(jobId);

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
              <span className="text-body whitespace-nowrap">{fmtAmount(it.kind === "part" ? (it.unit_price_cents * it.qty) : it.unit_price_cents)}</span>
              <form action={deleteJobItemAction} className="shrink-0">
                <input type="hidden" name="job_id" value={jobId} />
                <input type="hidden" name="item_id" value={it.id} />
                <button type="submit" className="text-red-300/70 hover:text-red-300 transition-colors">Verwijderen</button>
              </form>
            </li>
          ))}
        </ul>
        <div className="text-right text-sm font-semibold text-volt">Totaal: {fmtAmount(total)}</div>
      </section>

      {/* add forms */}
      <div className="grid md:grid-cols-2 gap-3">
        <form action={addPartItemAction} className="rounded-xl border border-edge bg-panel p-4 space-y-2">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white">Onderdeel uit catalogus</div>
            {/* Catalog management lives under Voorraad now — keep it one click away while facturing. */}
            <Link href="/admin/parts" className="text-xs text-volt/80 hover:text-volt transition-colors whitespace-nowrap">→ Onderdelencatalogus beheren</Link>
          </div>
          <select name="part_id" required className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
            <option value="">— kies onderdeel —</option>
            {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} — {fmtAmount(c.price_cents)}</option>)}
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

      {/* Issue #23 §2: apply a saved template to this job (parts + labor copied in one transaction) */}
      {templates.length > 0 && (
        <form action={applyTemplateToJobAction} className="rounded-xl border border-edge bg-panel p-4 space-y-2">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="text-xs font-semibold text-white">Template toepassen</div>
          <div className="flex gap-2">
            <select name="template_id" required className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
              <option value="">— kies template —</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.item_count} {(t.item_count === 1 ? "item" : "items")})</option>)}
            </select>
            <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">Toepassen</button>
          </div>
        </form>
      )}

      {/* Issue #23 §4: workflow status card — rendered only when statuses are configured */}
      {statuses.length > 0 && (
        <div className="rounded-xl border border-edge bg-panel p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="text-xs font-semibold text-white uppercase tracking-wide">Werkstatus</div>
            {currentStatusName ? (
              <div className="text-xs text-body/70">Huidige status: <span className="text-white font-semibold">{currentStatusName}</span></div>
            ) : (
              <div className="text-xs text-body/60">Nog geen status — job wordt niet van status voorzien (standgedrag).</div>
            )}
          </div>
          {allowedTransitions.length > 0 ? (
            <form action={setJobStatusAction} className="flex gap-2">
              <input type="hidden" name="job_id" value={jobId} />
              <select name="status_id" required className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
                <option value="">— kies nieuwe status —</option>
                {allowedTransitions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">Toepassen</button>
            </form>
          ) : (
            <div className="text-xs text-body/60">Geen andere statussen geconfigureerd om naar over te zetten — maak eerst een extra status onder Statussen.</div>
          )}
        </div>
      )}

      {/* Issue #23 §2 tail: custom job-field card — rendered only when definitions exist */}
      {fieldDefs.length > 0 && (
        <form action={saveJobFieldValuesAction} className="rounded-xl border border-edge bg-panel p-4 space-y-3">
          <div className="text-xs font-semibold text-white uppercase tracking-wide">Jobvelden</div>
          <input type="hidden" name="job_id" value={jobId} />
          <div className="grid gap-2 sm:grid-cols-2">
            {fieldDefs.map((d) => (
              <label key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-edge bg-ink px-3 py-2">
                <span className="text-xs text-body/80">{d.label}{d.required ? " *" : ""}</span>
                {d.type === "boolean" ? (
                  <select name={`def_${d.id}`} required={d.required} defaultValue={fieldValues[d.field_key] ?? ""} className="rounded-lg bg-panel border border-edge px-2 py-1 text-white text-xs focus:border-volt outline-none">
                    <option value="">—</option>
                    <option value="true">Ja</option>
                    <option value="false">Nee</option>
                  </select>
                ) : d.type === "select" ? (
                  <select name={`def_${d.id}`} required={d.required} defaultValue={fieldValues[d.field_key] ?? ""} className="rounded-lg bg-panel border border-edge px-2 py-1 text-white text-xs focus:border-volt outline-none">
                    <option value="">—</option>
                    {(JSON.parse(d.options || "[]") as string[]).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : d.type === "number" ? (
                  <input type="number" name={`def_${d.id}`} required={d.required} defaultValue={fieldValues[d.field_key] ?? ""} className="w-28 rounded-lg bg-panel border border-edge px-2 py-1 text-white text-xs focus:border-volt outline-none" />
                ) : d.type === "date" ? (
                  <input type="date" name={`def_${d.id}`} required={d.required} defaultValue={fieldValues[d.field_key] ?? ""} className="rounded-lg bg-panel border border-edge px-2 py-1 text-white text-xs focus:border-volt outline-none" />
                ) : (
                  <input type="text" name={`def_${d.id}`} required={d.required} defaultValue={fieldValues[d.field_key] ?? ""} className="flex-1 min-w-0 rounded-lg bg-panel border border-edge px-2 py-1 text-white text-xs focus:border-volt outline-none" />
                )}
              </label>
            ))}
          </div>
          {fieldDefs.some((d) => d.required) && <p className="text-[10px] text-body/50">Velden met * zijn verplicht.</p>}
        </form>
      )}

      {/* factuur module — alle wettelijk verplichte velden bewerkbaar */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display font-semibold text-white text-sm">Factuur</h2>
          {invoice && (
            <div className="ms-auto flex flex-wrap gap-2">
              <PopupLink href={absPath(`/admin/service/${jobId}/factuur`)} className="px-4 py-2 rounded-lg bg-panel border border-edge text-white text-xs hover:border-volt/60 transition-colors">{issued?"Afdrukken":"Concept bekijken"}</PopupLink>
              {issued&&!credit&&<a href={`mailto:?subject=${encodeURIComponent(`Factuur ${factuurLabel} — ${invoice.seller_name}`)}&body=${encodeURIComponent(`Beste ${invoice.customer_name?.trim() || "klant"},\n\nHierbij de factuur ${factuurLabel} voor service object #${jobId}: ${fmtAmount(invoice.gross_cents)}.\n\nMet vriendelijke groet,\n${invoice.seller_name}`)}`}
                className="px-4 py-2 rounded-lg bg-panel border border-edge text-white text-xs hover:border-volt/60 transition-colors">✉ Mailen</a>}
              {!issued&&<ConfirmForm action={deleteInvoiceAction as never} confirmMsg={`Factuur ${factuurLabel} verwijderen?`} className="ms-auto">
                <input type="hidden" name="job_id" value={jobId} />
                <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">Verwijderen</button>
              </ConfirmForm>}
 {!credit&&<ConfirmForm action={postInvoiceAction} confirmMsg={issued?"Volledig crediteren? Het origineel blijft bewaard.":"Het opgeslagen concept definitief uitgeven? Niet-opgeslagen wijzigingen worden niet meegenomen."}>
 <input type="hidden" name="job_id" value={jobId}/>
 <input type="hidden" name="invoice_id" value={invoice.id}/>
 <input type="hidden" name="kind" value={issued?"credit":"invoice"}/>
 <input type="hidden" name="version" value={version}/>
 <button className="rounded-lg bg-volt-action px-3 py-2 text-xs font-bold">{issued?"Volledig crediteren":"Opgeslagen concept uitgeven"}</button>
 </ConfirmForm>}
 {credit&&<PopupLink href={absPath(`/admin/service/${jobId}/factuur?credit=1`)} className="underline">Creditfactuur {credit.invoice_number} · {fmtAmount(credit.gross_cents)}</PopupLink>}

            </div>
          )}
        </div>
{posting&&posting!=="ok"&&<p role="alert">{posting==="number"?"Factuurnummer al in gebruik. Kies een ander nummer.":posting==="draft"?"Voeg eerst een factuurregel toe.":"De gegevens zijn gewijzigd. Controleer het document opnieuw."}</p>}
 {legacy&&<p>Oud concept zonder uitgiftehistorie. Controleer de regels en het nummer vóór uitgifte.</p>}
 {invoice&&<p>{credit?"Gecrediteerd · Maak een nieuwe opdracht voor de vervangende factuur.":issued?"Uitgegeven · Werkbonwijzigingen veranderen deze factuur niet.":"Concept · Sla wijzigingen op vóór uitgifte."}</p>}
 {invoice ? (
          <div className="rounded-xl border border-volt/30 bg-volt/5 p-3 text-xs text-body">
            Factuur <span className="text-white font-semibold">{factuurLabel}</span> — klant:{" "}
            <span className="text-white">{invoice.customer_name?.trim() || "anoniem"}</span>
            {invoice.customer_address?.trim() ? <> · adres: <span className="text-white">{invoice.customer_address}</span></> : ""} ·{" "}
            {vatCents != null
              ? <>subtl. <span className="text-white">{fmtAmount(net)}</span> + btw {invoice.vat_rate}% (<span className="text-white">{fmtAmount(vatCents)}</span>) = totaal <span className="text-volt font-semibold">{fmtAmount(invoice.gross_cents)}</span></>
              : <>totaal <span className="text-volt font-semibold">{fmtAmount(net)}</span> (nog geen btw-tarief)</>}
          </div>
        ) : (
          <p className="text-xs text-body">Nog geen factuur — vul hieronder de verplichte gegevens in en sla een concept op.</p>
        )}
        {!issued&&<form action={saveInvoiceAction} className="rounded-xl border border-edge bg-panel/40 p-4 space-y-3">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="grid gap-2 md:grid-cols-2">
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Klantnaam</span>
              <input name="customer_name" defaultValue={invoice?.customer_name ?? job.customer_name ?? ""} placeholder="Volledige naam (geen postbus)" maxLength={120} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Klantadres</span>
              <input name="customer_address" defaultValue={invoice?.customer_address ?? ""} placeholder="Straat + huisnummer, postcode en plaats (geen postbus)" maxLength={200} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Factuurnummer</span>
              <input name="invoice_number" defaultValue={invoice?.invoice_number ?? ""} placeholder={`leeg = automatisch bij uitgifte`} maxLength={40} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Factuurdatum</span>
              <input name="invoice_date" type="date" defaultValue={invoice?.invoice_date ?? todayISO()} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Leveringsdatum / diensttijdvak</span>
              <input name="delivery_text" defaultValue={invoice?.delivery_text ?? ""} placeholder="bv. 12-03-2026, of 'maart 2026' voor een tijdvak" maxLength={120} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">BTW-tarief (%)</span>
                <select name="vat_rate" defaultValue={String(invoice?.vat_rate ?? resolveVatRate())} className={inp}>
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
              <input name="payment_terms" defaultValue={invoice?.payment_terms ?? (resolveDefaultPaymentTerms() ?? "")} placeholder="bv. 14 dagen, contant bij levering…" maxLength={120} className={inp} /></label>
            <label className="space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">Referentie / inkoopnummer</span>
              <input name="reference" defaultValue={invoice?.reference ?? ""} placeholder="optioneel — als de klant daarom vraagt" maxLength={120} className={inp} /></label>
          </div>
          <button type="submit" className="px-5 py-2 rounded-lg bg-volt-action hover:bg-volt-dim text-white text-sm font-semibold transition-colors w-fit">
            Concept opslaan
          </button>
        </form>}
      </section>

      {/* delete job */}
      <div className="pt-2 border-t border-edge/60">
        {!issued&&<ConfirmForm action={deleteServiceJobAction as never} confirmMsg={`Service object #${job.id} incl. eventuele factuur verwijderen?`}>
          <input type="hidden" name="id" value={jobId} />
          <button type="submit" className="px-4 py-2 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">Service object verwijderen</button>
        </ConfirmForm>}
      </div>
    </div>
  );
}
