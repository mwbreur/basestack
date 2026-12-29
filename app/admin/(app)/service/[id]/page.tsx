import {ActionForm} from "@/components/ActionForm";
import {InternalCosts} from "../InternalCosts";
import {hasExpenses,voided} from "@/lib/costs";
import {ShowroomReturn} from "../ShowroomReturn";
import {stageLabel} from "@/lib/vehicle";
import {OrderForm} from "../OrderForm";
import {choices,intake,intakePhotos} from "@/lib/orders";
import {billing} from "@/lib/customers";
import {person} from "@/lib/customer-fields";
import {tr} from "@/lib/vehicle";
import {mediaUrl,thumbUrl} from "@/lib/urls";
import { InvoiceCustomer } from "../../customers/InvoiceCustomer";
import { hasPerm } from "@/lib/permissions";
import { PartPicker } from "./PartPicker";
import {readInvoice} from "@/lib/invoices";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import {resolveVatRate, resolveDefaultPaymentTerms} from "@/lib/invoice-defaults";
import { fmtAmount } from "@/lib/format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { settled,getServiceJob, listJobItems, listCatalog, jobTotalCents, listBikes, listJobTemplates, listJobStatuses, listStatusTransitions, listJobFieldDefs, getJobFieldValues, getAdminLang } from "@/lib/db";
import { ConfirmForm } from "@/components/ConfirmForm";
import { PopupLink } from "@/components/PopupLink";
import { absPath } from "@/lib/absPath";
import { addPartItemAction, addLaborItemAction, deleteJobItemAction, postInvoiceAction, saveInvoiceAction, deleteInvoiceAction, deleteServiceJobAction, applyTemplateToJobAction, setJobStatusAction, saveJobFieldValuesAction } from "../actions";
import { site } from "@/lib/site";
import { t } from "@/lib/admin-i18n";
import { invoiceMailtoHref } from "@/lib/invoice-mail"; // shared mail-compose — never inline template fills on pages

export const metadata = { title: "Service object — admin" };

const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "2-digit" });
/** Local-today as YYYY-MM-DD — pre-fill for the factuurdatum date input. */
const todayISO = () => new Date().toLocaleDateString("en-CA");
const inp = "w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none";

export default async function ServiceJobPage({ params,searchParams }: {searchParams:Promise<{posting?:string}>, params: Promise<{ id: string }> }) {
  const { username, role } = await requireAreaPage("jobs"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #41: per-admin UI language
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isFinite(jobId)) notFound();
  const job = getServiceJob(jobId);
  if (!job) notFound();

  const frozen=settled(jobId);
  const link=intake(jobId);
  const canSee=hasPerm(role,"customers");
  const address=canSee&&link?.customer_id?billing(link.customer_id):undefined;
  const photos=intakePhotos(jobId);
  const l=tr(lang);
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
        <Link href="/admin/service" className="text-xs text-body hover:text-volt transition-colors">← {l("jobs")}</Link>
        <h1 className="font-display text-xl md:text-2xl font-bold">{t(lang, "service.objectTitle")} #{job.id} · {l(link?.internal?"internal":"external")}</h1>
      </div>

      {/* header info */}
      <div className="rounded-xl border border-edge bg-panel/60 p-4 text-sm space-y-1">
        <div><span className="text-body">{t(lang, "service.bikeLabel")}</span> <span className="text-white">{bike ? <Link className="underline" href={"/admin/workshop/"+bike.id}>{bike.make} {bike.model} · {bike.kenteken||bike.frame_number||"#"+bike.id}</Link> : t(lang, "service.noBikeLink")}</span></div>
        {canSee&&<div><span className="text-body"> {t(lang, "service.customerLabel")}</span> <span className="text-white">{job.customer_name?.trim() || <span className="italic text-body/70">{t(lang, "service.anonymous")}</span>}</span> {link?.customer_id&&<Link className="underline" href={"/admin/customers/"+link.customer_id}>{l("profile")}</Link>}</div>}
        {job.description && <div><span className="text-body">{t(lang, "service.jobLabel")}</span> <span className="text-white whitespace-pre-wrap">{job.description}</span></div>}
        <div className="text-xs text-body/60">{t(lang, "service.createdAt")} {fmtDate(job.created_at)}</div>
      </div>

      <details className="space-y-3">
        <summary className="cursor-pointer">{l("intake")} · {issued||frozen?l("profile"):t(lang,"customer.edit")} · {l("pictures")} ({photos.length})</summary>
        {issued||frozen?<div className="whitespace-pre-wrap">{link?.reading} {link?.unit} · {l("fuel")} {link?.fuel} · {l("keys")} {link?.keys}<p>{link?.damage}</p><p>{link?.remarks}</p></div>:
        <OrderForm key={link?.revision??0} record={canSee?job:{...job,customer_name:null}} link={link&&!canSee?{...link,customer_id:null}:link} lang={lang} locked={!!invoice||hasExpenses(jobId)||voided(jobId)} {...choices(role,job.id)}/>}
        <div className="flex flex-wrap gap-2">{photos.map(path=><a key={path} href={mediaUrl(path)} target="_blank" rel="noopener"><img className="w-36 rounded-lg" src={mediaUrl(thumbUrl(path))} alt={l("pictures")}/></a>)}</div>
      </details>
      {bike&&<ShowroomReturn id={bike.id} job={jobId} role={role} lang={lang}/>}
      {frozen&&<p className="text-sm text-amber-200">{lang==="en"?"Closed at ownership transfer. This order is read-only.":"Afgesloten bij eigendomsoverdracht. Deze werkorder is alleen-lezen."}</p>}
      {link?.internal?<InternalCosts job={jobId} id={job.bike_id} role={role} lang={lang}/>:<>
      {/* items */}
      <section className="space-y-2">
        <h2 className="font-display font-semibold text-white text-sm">{t(lang, "service.itemsHeading")}</h2>
        {items.length === 0 && <p className="text-xs text-body">{t(lang, "service.noItemsHint")}</p>}
        <ul className="space-y-1.5">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-2 text-xs bg-panel/60 border border-edge rounded-lg px-3 py-2">
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${it.kind === "part" ? "bg-sky-500/15 text-sky-300" : "bg-amber-500/15 text-amber-300"}`}>
                {it.kind === "part" ? t(lang, "service.kindPart") : t(lang, "service.kindLabor")}
              </span>
              <span className="text-white flex-1 min-w-0 break-words">
                {it.kind === "part" ? `${it.part_name ?? `#${it.part_id}`}${it.label ? " — " + it.label : ""} × ${it.qty}` : it.label}
              </span>
              <span className="text-body whitespace-nowrap">{fmtAmount(it.kind === "part" ? (it.unit_price_cents * it.qty) : it.unit_price_cents)}</span>
              {!frozen&&<form action={deleteJobItemAction} className="shrink-0">
                <input type="hidden" name="job_id" value={jobId} />
                <input type="hidden" name="item_id" value={it.id} />
                <button type="submit" className="text-red-300/70 hover:text-red-300 transition-colors">{t(lang, "service.delete")}</button>
              </form>}
            </li>
          ))}
        </ul>
        <div className="text-right text-sm font-semibold text-volt">{t(lang, "service.totalLabel")} {fmtAmount(total)}</div>
      </section>

      {!frozen&&<>
      <div className="grid md:grid-cols-2 gap-3">
        <form action={addPartItemAction} className="rounded-xl border border-edge bg-panel p-4 space-y-2">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white">{t(lang, "service.partFromCatalog")}</div>
            {/* Catalog management lives under Voorraad now — keep it one click away while facturing. */}
            <Link href="/admin/parts" className="text-xs text-volt/80 hover:text-volt transition-colors whitespace-nowrap">{t(lang, "service.manageCatalog")}</Link>
          </div>
          <PartPicker options={catalog.map(c => ({
            id: c.id, name: c.name, price: fmtAmount(c.price_cents),
            askPrice: !!c.ask_price, askDescription: !!c.ask_description,
          }))} labels={{
            choose: t(lang, "service.choosePartOption"), price: t(lang, "parts.unitPrice"),
            description: t(lang, "parts.descriptionPrompt"), edit: t(lang, "parts.editEntry"),
            confirm: t(lang, "parts.confirmEntry"), cancel: t(lang, "parts.cancelEntry"),
            hint: t(lang, "parts.promptHint"), variable: t(lang, "parts.askPrice"),
          }} />
          <div className="flex gap-2">
            <input name="qty" type="number" min={1} defaultValue={1} className="w-20 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none" />
            <button type="submit" className="flex-1 px-3 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">{t(lang, "service.addButton")}</button>
          </div>
        </form>
        <form action={addLaborItemAction} className="rounded-xl border border-edge bg-panel p-4 space-y-2">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="text-xs font-semibold text-white">{t(lang, "service.laborHeading")}</div>
          <input name="label" placeholder={t(lang, "service.laborDescriptionPlaceholder")} required maxLength={200}
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
          <div className="flex gap-2">
            <input name="cost" type="number" step="0.01" min="0" placeholder={t(lang, "service.costPlaceholder")} required
              className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm placeholder:text-body/50 focus:border-volt outline-none" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">{t(lang, "service.addButton")}</button>
          </div>
        </form>
      </div>

      {/* Issue #23 §2: apply a saved template to this job (parts + labor copied in one transaction) */}
      {templates.length > 0 && (
        <form action={applyTemplateToJobAction} className="rounded-xl border border-edge bg-panel p-4 space-y-2">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="text-xs font-semibold text-white">{t(lang, "service.applyTemplateHeading")}</div>
          <div className="flex gap-2">
            <select name="template_id" required className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
              <option value="">{t(lang, "service.chooseTemplateOption")}</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.item_count} {(t.item_count === 1 ? "item" : "items")})</option>)}
            </select>
            <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">{t(lang, "service.applyButton")}</button>
          </div>
        </form>
      )}

      </>}</>}
      {/* Issue #23 §4: workflow status card — rendered only when statuses are configured */}
      {!frozen&&statuses.length > 0 && (
        <div className="rounded-xl border border-edge bg-panel p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="text-xs font-semibold text-white uppercase tracking-wide">{t(lang, "service.workStatus")}</div>
            {currentStatusName ? (
              <div className="text-xs text-body/70">{t(lang, "service.currentStatus")} <span className="text-white font-semibold">{stageLabel(lang,currentStatusName)}</span></div>
            ) : (
              <div className="text-xs text-body/60">{t(lang, "service.noStatusNote")}</div>
            )}
          </div>
          {allowedTransitions.length > 0 ? (
            <ActionForm preserve action={setJobStatusAction}><div className="flex gap-2">
              <input type="hidden" name="job_id" value={jobId} />
              <select name="status_id" required className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none">
                <option value="">{t(lang, "service.chooseNewStatusOption")}</option>
                {allowedTransitions.map((s) => <option key={s.id} value={s.id}>{stageLabel(lang,s.name)}</option>)}
              </select>
              <button type="submit" className="px-4 py-2 rounded-lg bg-volt/15 border border-volt/30 text-volt text-xs font-semibold hover:bg-volt/25 transition-colors">{t(lang, "service.applyButton")}</button>
            </div></ActionForm>
          ) : (
            <div className="text-xs text-body/60">{t(lang, "service.noTransitionsNote")}</div>
          )}
        </div>
      )}

      {/* Issue #23 §2 tail: custom job-field card — rendered only when definitions exist */}
      {!frozen&&fieldDefs.length > 0 && (
        <form action={saveJobFieldValuesAction} className="rounded-xl border border-edge bg-panel p-4 space-y-3">
          <div className="text-xs font-semibold text-white uppercase tracking-wide">{t(lang, "service.jobFields")}</div>
          <input type="hidden" name="job_id" value={jobId} />
          <div className="grid gap-2 sm:grid-cols-2">
            {fieldDefs.map((d) => (
              <label key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-edge bg-ink px-3 py-2">
                <span className="text-xs text-body/80">{d.label}{d.required ? " *" : ""}</span>
                {d.type === "boolean" ? (
                  <select name={`def_${d.id}`} required={d.required} defaultValue={fieldValues[d.field_key] ?? ""} className="rounded-lg bg-panel border border-edge px-2 py-1 text-white text-xs focus:border-volt outline-none">
                    <option value="">—</option>
                    <option value="true">{t(lang, "service.yes")}</option>
                    <option value="false">{t(lang, "service.no")}</option>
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
          {fieldDefs.some((d) => d.required) && <p className="text-[10px] text-body/50">{t(lang, "service.requiredNote")}</p>}
        </form>
      )}

      {!frozen&&!link?.internal&&hasPerm(role,"invoices")&&
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display font-semibold text-white text-sm">{t(lang, "service.invoiceHeading")}</h2>
          {invoice && (
            <div className="ms-auto flex flex-wrap gap-2">
              <PopupLink href={absPath(`/admin/service/${jobId}/factuur`)} className="px-4 py-2 rounded-lg bg-panel border border-edge text-white text-xs hover:border-volt/60 transition-colors">{issued?t(lang, "service.printButton"):t(lang, "service.viewDraft")}</PopupLink>
              {issued&&!credit&&<a href={invoiceMailtoHref(lang, {customerName: invoice.customer_name, number: factuurLabel, jobId, grossCents: invoice.gross_cents, sellerName: invoice.seller_name})}
                className="px-4 py-2 rounded-lg bg-panel border border-edge text-white text-xs hover:border-volt/60 transition-colors">{t(lang, "service.mailButton")}</a>}
              {!issued&&<ConfirmForm action={deleteInvoiceAction as never} confirmMsg={t(lang, "service.deleteInvoiceConfirm").replace("{invoice}", factuurLabel)} className="ms-auto">
                <input type="hidden" name="job_id" value={jobId} />
                <button type="submit" className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">{t(lang, "service.delete")}</button>
              </ConfirmForm>}
 {!credit&&<ConfirmForm action={postInvoiceAction} confirmMsg={issued?t(lang, "service.creditConfirm"):t(lang, "service.issueDraftConfirm")}>
 <input type="hidden" name="job_id" value={jobId}/>
 <input type="hidden" name="invoice_id" value={invoice.id}/>
 <input type="hidden" name="kind" value={issued?"credit":"invoice"}/>
 <input type="hidden" name="version" value={version}/>
 <button className="rounded-lg bg-volt-action px-3 py-2 text-xs font-bold">{issued?t(lang, "service.creditButton"):t(lang, "service.issueDraftButton")}</button>
 </ConfirmForm>}
 {credit&&<PopupLink href={absPath(`/admin/service/${jobId}/factuur?credit=1`)} className="underline">{t(lang, "service.creditLabel")} {credit.invoice_number} · {fmtAmount(credit.gross_cents)}</PopupLink>}

            </div>
          )}
        </div>
{posting&&posting!=="ok"&&<p role="alert">{posting==="number"?t(lang, "service.postingNumberTaken"):posting==="draft"?t(lang, "service.postingNeedsLine"):t(lang, "service.postingChanged")}</p>}
 {legacy&&<p>{t(lang, "service.legacyDraftNote")}</p>}
 {invoice&&<p>{credit?t(lang, "service.stateCredited"):issued?t(lang, "service.stateIssued"):t(lang, "service.stateDraft")}</p>}
 {invoice ? (
          <div className="rounded-xl border border-volt/30 bg-volt/5 p-3 text-xs text-body">
            {t(lang, "service.summaryInvoice")} <span className="text-white font-semibold">{factuurLabel}</span> — {t(lang, "service.summaryCustomer")}{" "}
            <span className="text-white">{invoice.customer_name?.trim() || t(lang, "service.anonym")}</span>
            {invoice.customer_address?.trim() ? <> · {t(lang, "service.summaryAddress")}: <span className="text-white">{invoice.customer_address}</span></> : ""} ·{" "}
            {vatCents != null
              ? <>{t(lang, "service.summarySubtotal")} <span className="text-white">{fmtAmount(net)}</span> + {t(lang, "service.summaryVat")} {invoice.vat_rate}% (<span className="text-white">{fmtAmount(vatCents)}</span>) = {t(lang, "service.summaryTotal")} <span className="text-volt font-semibold">{fmtAmount(invoice.gross_cents)}</span></>
              : <>{t(lang, "service.summaryTotal")} <span className="text-volt font-semibold">{fmtAmount(net)}</span> ({t(lang, "service.noVatRate")})</>}
          </div>
        ) : (
          <p className="text-xs text-body">{t(lang, "service.noInvoiceHint")}</p>
        )}
        {!issued&&<form action={saveInvoiceAction} className="rounded-xl border border-edge bg-panel/40 p-4 space-y-3">
          <input type="hidden" name="job_id" value={jobId} />
          <div className="grid gap-4 xl:grid-cols-2">
            <fieldset className="min-w-0 rounded-xl border border-edge bg-ink/40 p-4">
              <legend className="px-2 text-sm font-semibold text-white">{t(lang, "service.customerDetails")}</legend>
              {hasPerm(role, "customers") && hasPerm(role, "invoices") && <InvoiceCustomer lang={lang}/>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="min-w-0 space-y-1 sm:col-span-2"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblCustomerName")}</span>
                  <input name="customer_name" defaultValue={invoice?.customer_name ?? (address?(address.company||person(address)):null) ?? job.customer_name ?? ""} placeholder={t(lang, "service.phCustomerName")} maxLength={120} className={inp} /></label>
                <label className="min-w-0 space-y-1 sm:col-span-2"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblCustomerEmail")}</span>
                  <input name="customer_email" type="email" defaultValue={invoice?.customer_email ?? ""} placeholder={t(lang, "service.phCustomerEmail")} maxLength={120} className={inp} />
                  <span className="text-[10px] text-body/60">{t(lang, "service.customerEmailHint")}</span></label>
                <label className="min-w-0 space-y-1">
                  <span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.customer_city")}</span>
                  <input name="customer_city" defaultValue={invoice?.customer_city ?? (!invoice?address?.city:null) ?? ""} maxLength={80} className={inp} />
                  </label>
                <label className="min-w-0 space-y-1">
                  <span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.customer_postcode")}</span>
                  <input name="customer_postcode" defaultValue={invoice?.customer_postcode ?? (!invoice?address?.postcode:null) ?? ""} maxLength={16} className={inp} />
                  </label>
                <label className="min-w-0 space-y-1 sm:col-span-2">
                  <span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.customer_street")}</span>
                  <input name="customer_street" defaultValue={invoice?.customer_street ?? (!invoice?address?.street:null) ?? (invoice && !invoice.customer_city && !invoice.customer_postcode && !invoice.customer_house_number && !invoice.customer_addition ? invoice.customer_address ?? "" : "")} maxLength={200} className={inp} />
                  </label>
                <label className="min-w-0 space-y-1">
                  <span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.customer_house_number")}</span>
                  <input name="customer_house_number" defaultValue={invoice?.customer_house_number ?? (!invoice?address?.house_number:null) ?? ""} maxLength={12} className={inp} />
                  </label>
                <label className="min-w-0 space-y-1">
                  <span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.customer_addition")}</span>
                  <input name="customer_addition" defaultValue={invoice?.customer_addition ?? (!invoice?address?.addition:null) ?? ""} maxLength={24} className={inp} />
                  </label>
              </div>
            </fieldset>
            <fieldset className="min-w-0 rounded-xl border border-edge bg-ink/40 p-4">
              <legend className="px-2 text-sm font-semibold text-white">{t(lang, "service.companyDetails")}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="min-w-0 space-y-1 sm:col-span-2"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblSellerName")}</span>
                  <input name="seller_name" defaultValue={invoice?.seller_name ?? site.name} maxLength={120} className={inp} /></label>
                <label className="min-w-0 space-y-1 sm:col-span-2"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblSellerAddress")}</span>
                  <input name="seller_address" defaultValue={invoice?.seller_address ?? `${site.address.street}, ${site.address.zip} ${site.address.city}`} maxLength={200} className={inp} /></label>
                <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblKvk")}</span>
                  <input name="kvk_number" defaultValue={invoice?.kvk_number ?? site.kvk} maxLength={40} className={inp} /></label>
                <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblBtwId")}</span>
                  <input name="btw_id" defaultValue={invoice?.btw_id ?? site.btw} maxLength={60} className={inp} /></label>
                <label className="min-w-0 space-y-1 sm:col-span-2"><span className="text-[11px] uppercase tracking-wide text-body">IBAN</span>
                  <input name="iban" defaultValue={invoice?.iban ?? ""} placeholder="NL00 BANK 0000 0000 00" maxLength={40} className={inp} /></label>
              </div>
            </fieldset>
          </div>
          <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
            <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblInvoiceNumber")}</span>
                <input name="invoice_number" defaultValue={invoice?.invoice_number ?? ""} placeholder={t(lang, "service.phInvoiceNumber")} maxLength={40} className={inp} /></label>
            <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblInvoiceDate")}</span>
                <input name="invoice_date" type="date" defaultValue={invoice?.invoice_date ?? todayISO()} className={inp} /></label>
            <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblDelivery")}</span>
                <input name="delivery_text" defaultValue={invoice?.delivery_text ?? ""} placeholder={t(lang, "service.phDelivery")} maxLength={120} className={inp} /></label>
            <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblVatRate")}</span>
                <select name="vat_rate" defaultValue={String(invoice?.vat_rate ?? resolveVatRate())} className={inp}>
                <option value="21">{t(lang, "service.vatStandard")}</option>
                <option value="9">9%</option>
                <option value="0">0%</option>
                </select></label>
            <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblPaymentTerms")}</span>
                <input name="payment_terms" defaultValue={invoice?.payment_terms ?? (resolveDefaultPaymentTerms() ?? "")} placeholder={t(lang, "service.phPaymentTerms")} maxLength={120} className={inp} /></label>
            <label className="min-w-0 space-y-1"><span className="text-[11px] uppercase tracking-wide text-body">{t(lang, "service.lblReference")}</span>
                <input name="reference" defaultValue={invoice?.reference ?? ""} placeholder={t(lang, "service.phReference")} maxLength={120} className={inp} /></label>
          </div>
          <button type="submit" className="px-5 py-2 rounded-lg bg-volt-action hover:bg-volt-dim text-white text-sm font-semibold transition-colors w-fit">
            {t(lang, "service.saveDraft")}
          </button>
        </form>}
      </section>}

      {/* delete job */}
      <div className="pt-2 border-t border-edge/60">
        {!frozen&&!issued&&!link&&<ConfirmForm action={deleteServiceJobAction as never} confirmMsg={t(lang, "service.deleteJobConfirm").replace("{id}", String(job.id))}>
          <input type="hidden" name="id" value={jobId} />
          <button type="submit" className="px-4 py-2 rounded-lg border border-red-500/30 text-red-300 text-xs hover:bg-red-500/10 transition-colors">{t(lang, "service.deleteJobButton")}</button>
        </ConfirmForm>}
      </div>
    </div>
  );
}