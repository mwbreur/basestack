import {IntakePhotos} from "@/components/IntakePhotos";
import {BikeIdentity,ProductionYear} from "./BikeIdentity";
import {currentYear} from "@/lib/intake";
import {makes} from "@/lib/registration";
import {budget} from "@/lib/costs";
import {priceLabels} from "@/lib/price-labels";
import {latest} from "@/lib/odometer";
import {ReadingFields} from "@/components/ReadingFields";
import {Registration} from "./Registration";
import {registration} from "@/lib/registration";
import {customers} from "@/lib/customers";
import {tr} from "@/lib/vehicle";
import { BikeOptions } from "./BikeOptions";
import { hasPerm } from "@/lib/permissions";
import { getBikeOptions, listCatalog, bikeCostVersion } from "@/lib/db";
import { currencyCode } from "@/lib/format";
import { BikePricing } from "@/components/BikePricing";
import Link from "next/link";
import { db, type BikeRow, bikePhotos, activeCategories, allCategoryFields, getBikeFieldValues, getTranslation, getBikePurchasePrice, getBikeCosts, listEntryNotes, listServiceJobs } from "@/lib/db";
import { collectBikeTimeline, type TimelineEvent, type TimelineReaders } from "@/lib/timeline"; // Issue #99: derived history, no new tables
import { BikeCategoryFields } from "@/components/BikeCategoryFields";
import { PhotoManager } from "@/components/PhotoManager";
import { saveBikeAction } from "./actions";
import { absPath } from "@/lib/absPath";
import { ActionForm } from "@/components/ActionForm";
import { Button } from "@/components/ui";


import { inputCls } from "@/lib/ui"; // Issue #24 §1: design-system primitives (single source of truth)
import { t } from "@/lib/admin-i18n";

const fmtAt = (isoTs: string) => new Date(isoTs).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" });

/** Issue #99: injected readers over existing records — derivation only, nothing is stored. */
function dbTimelineReaders(): TimelineReaders {
  return {
    enquiries: () => db.prepare(`
      SELECT 'inkoop' AS source, i.id, i.name, i.phone, i.email, i.kenteken AS topic, i.created_at AS received_at,
             COALESCE(o.status,'nieuw') AS status, NULL AS reminder_sent
      FROM inkoop_requests i LEFT JOIN enquiry_overlay o ON o.entity='inkoop' AND o.entity_id=i.id
      UNION ALL
      SELECT 'afspraak', a.id, a.name, a.phone, a.email, COALESCE(a.service, a.preferred_date), a.created_at,
             COALESCE(o.status,'nieuw'), a.reminder_sent
      FROM appointments a LEFT JOIN enquiry_overlay o ON o.entity='afspraak' AND o.entity_id=a.id
    `).all() as ReturnType<TimelineReaders["enquiries"]>,
    notesFor: (entity, entityId) => listEntryNotes(entity, entityId).map((n) => ({ entity, entity_id: entityId, note: n.note, created_at: n.created_at })),
    jobs: () => listServiceJobs().map((j) => ({ id: j.id, bike_id: j.bike_id ?? null, customer_name: j.customer_name ?? null, description: j.description ?? "", created_at: j.created_at })),
    invoices: () => db.prepare("SELECT job_id, customer_name, total_cents, invoice_number, issued_at, created_at FROM invoices").all() as ReturnType<TimelineReaders["invoices"]>,
    credits: () => db.prepare("SELECT job_id, number, posted_at FROM invoice_documents WHERE kind='credit'").all() as ReturnType<TimelineReaders["credits"]>,
  };
}

export function BikeEditor({ bike, lang, role, workshop=false,customerId }: {workshop?:boolean;customerId?:number; bike?: BikeRow; lang: "nl" | "en"; role: string }) {
  const r=registration(bike?.id??0);
  const known=hasPerm(role,"customers");
  const rows=known?[...customers(),...customers(true).filter(c=>c.id===r.customer_id)]:null;
  const reg=!bike&&(workshop||!known)?{...r,owner:"customer" as const,purpose:"workshop" as const,customer_id:rows?.find(c=>c.id===customerId)?.id??null}:r;
  const last=bike?latest(bike.id):undefined;
  const costs = bike ? getBikeCosts(bike.id) : [];
  const inventory = hasPerm(role, "inventory");
  const parts = inventory ? listCatalog().map(c => ({
    id:c.id, name:c.name, stock:c.stock_qty, cents:c.buy_price_incl_cents ?? 0, url:c.wholesaler_url,
    askPrice:!!c.ask_price || !c.buy_price_incl_cents, askDescription:!!c.ask_description
  })) : [];
  const photos = bike ? bikePhotos(bike.id).map(({ id, path }) => ({ id, path })) : [];
  const categories = activeCategories();
  const events = bike ? collectBikeTimeline(dbTimelineReaders(), bike.id, role, { kenteken: bike.kenteken }) : [];
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{t(lang, "bikes.editorTitle")}</h1>

      {bike&&<Link className="inline-block text-volt" href={"/admin/workshop/"+bike.id}>{tr(lang)("open")}{known?(reg.owner==="company"?(lang==="en"?" · Sell":" · Verkopen"):(lang==="en"?" · Purchase / trade-in":" · Overnemen / Inruilen")):""} →</Link>}
      <ActionForm preserve action={saveBikeAction} className="space-y-4">
        <input type="hidden" name="id" value={bike?.id ?? ""} />

        <Registration lang={lang} r={{...reg,customer_id:known?reg.customer_id:null}} rows={rows}
          hidden={bike?!!bike.hidden:true} existing={!!bike} vin={bike?.frame_number??""} number={bike?.kenteken??""}
          pricing={<BikePricing currency={currencyCode()} lang={lang} sale={bike?.price_cents} purchase={bike ? getBikePurchasePrice(bike.id) : null} costs={costs} version={bikeCostVersion(costs)} parts={parts} inventory={inventory} budget={budget(bike?.id??0)} labels={priceLabels(lang)} />} stockFields={<label className="text-sm"><span className="text-body">{t(lang, "bikes.statusLabel")}</span>
            <select name="status" defaultValue={bike?.status ?? "available"} className={inputCls}>
              <option value="available">{t(lang, "bikes.statusAvailable")}</option>
              <option value="reserved">{t(lang, "bikes.statusReserved")}</option>

            </select></label>}/>
        <BikeIdentity lang={lang} brands={makes()} make={bike?.make} model={bike?.model} models={db.prepare("SELECT DISTINCT make,model FROM bikes ORDER BY model").all() as {make:string;model:string}[]}/>
        <div className="grid grid-cols-2 gap-3">
          <ProductionYear lang={lang} year={bike?.year} max={currentYear()}/>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.engineLabel")}</span>
            <input name="engine_cc" type="number" min={0} max={5000} defaultValue={bike?.engine_cc ?? ""} placeholder={t(lang, "bikes.enginePlaceholder")} className={inputCls} /></label>
        </div>



        <div className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="last_event" value={last?.id??0}/>
          <ReadingFields bike lang={lang} previous={last?.km??bike?.mileage} initial={last?.reading??bike?.mileage} unit={last?.unit}/>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.powerLabel")}</span>
            <input name="power_kw" type="number" step="0.1" min={0} max={500} defaultValue={bike?.power_kw ?? ""} placeholder={t(lang, "bikes.powerPlaceholder")} className={inputCls} /></label>

        </div>

        <BikeCategoryFields categories={categories.map((c) => ({ id: c.id, label: c.label }))}
          fieldsByCategory={Object.fromEntries(categories.map((c) => [String(c.id), allCategoryFields(c.id).filter((f) => f.active).map((f) => ({ field_key: f.field_key, label: f.label, type: f.type, required: f.required, unit: f.unit, options: f.options, sort_order: f.sort_order }))]))}
          values={bike ? getBikeFieldValues(bike.id) : undefined} initialCategoryId={bike?.category_id ?? undefined} />

        <label className="block text-sm">{tr(lang)("notes")}<textarea rows={2} name="private_notes" maxLength={4000} defaultValue={reg.notes} className={inputCls}/></label>
        <BikeOptions lang={lang} initial={bike ? getBikeOptions(bike.id) : []} />

        <label className="text-sm block"><span className="text-body">{t(lang, "bikes.descriptionLabel")}</span>
          <textarea name="description" rows={4} defaultValue={bike?.description ?? ""} placeholder={t(lang, "bikes.descriptionPlaceholder")} className={inputCls + " resize-y"} />
        </label>

        <label className="text-sm block"><span className="text-body">{t(lang, "bikes.descriptionEnLabel")}</span>
          <textarea name="description_en" rows={2} defaultValue={bike ? getTranslation("bikes", bike.id, "description", "en") ?? "" : ""} placeholder={t(lang, "bikes.descriptionEnPlaceholder")} className={inputCls + " resize-y"} />
        </label>

        <details className="pt-2" open>
          <summary className="cursor-pointer text-sm text-body/70 hover:text-volt">{t(lang, "bikes.managePhotos")} ({photos.length})</summary>
          <IntakePhotos key={reg.revision} name="photos" lang={lang} title={t(lang,"bikes.addPhotosOnSave")}/>
          {bike && photos.length > 0 && <div className="mt-3">
            <PhotoManager bikeId={bike.id} currentPathIds={photos} showUploader={false} />
          </div>}
        </details>

        <div className="flex gap-3 pt-2">
          <Button type="submit">{t(lang, "bikes.save")}</Button>
          <a href={absPath(reg.purpose==="stock"?"/admin/bikes":"/admin/workshop")} className="px-5 py-3 rounded-xl border border-edge text-body hover:text-white transition-colors">{t(lang, "bikes.cancel")}</a>
        </div>
      </ActionForm>

      {/* Issue #99: derived timeline for this motorcycle — workshop jobs, invoices/credits and
          trade-in enquiries naming the kenteken. Permission-filtered server-side; every event
          links to the authoritative record. Auditability deferred (records stay immutable sources). */}
      <details className="pt-2" open data-testid={`bike-timeline-${bike?.id ?? "new"}`}>
        <summary className="cursor-pointer text-sm text-body/70 hover:text-volt select-none">{t(lang, "timeline.cardTitle")}</summary>
        {(() => {
          if (events.length === 0) return <p className="mt-2 text-xs text-body/70">{t(lang, "timeline.empty")}</p>;
          return (
            <ul className="mt-3 space-y-1.5 border-l border-edge pl-3" data-testid="timeline-events">
              {events.map((e: TimelineEvent, i: number) => (
                <li key={`${e.kind}-${i}`} className="text-xs">
                  <span className="text-body/70 mr-2">{fmtAt(e.at)}</span>
                  <Link href={e.href} className="hover:text-volt underline decoration-edge">{t(lang, e.titleKey)}</Link>
                  {e.summary && <span className="text-body ml-2">{e.summary}</span>}
                  {e.restricted && <span className="text-body/50 ml-2">· {t(lang, "timeline.restrictedNote")}</span>}
                </li>
              ))}
            </ul>
          );
        })()}
      </details>
    </div>
  );
}
