import { BikeOptions } from "../../BikeOptions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import type { Metadata } from "next";
import { db, getBikeOptions, listBikes, bikePhotos, activeCategories, allCategoryFields, getBikeFieldValues, getTranslation, getBikePurchasePrice, getAdminLang, listEntryNotes, listServiceJobs } from "@/lib/db";
import { collectBikeTimeline, type TimelineEvent, type TimelineReaders } from "@/lib/timeline"; // Issue #99: derived history, no new tables
import { BikeCategoryFields } from "@/components/BikeCategoryFields";
import { PhotoManager } from "@/components/PhotoManager";
import { saveBikeAction } from "../../actions";
import { absPath } from "@/lib/absPath";
import { ActionForm } from "@/components/ActionForm";
import { Button } from "@/components/ui";

export const metadata: Metadata = { title: "Motor bewerken — admin" };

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

export default async function EditBikePage({ params }: { params: Promise<{ id: string }> }) {
  const { username, role } = await requireAreaPage("vehicles"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const { id } = await params;
  const bikeId = Number(id);
  const bike = Number.isFinite(bikeId) ? listBikes().find((b) => b.id === bikeId) : undefined;
  if (!bike) notFound();

  const purchasePriceCents = getBikePurchasePrice(bike.id);
  const photos = bikePhotos(bike.id).map((p) => ({ id: p.id, path: p.path }));

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{bike.make} {bike.model} · {bike.year}</h1>

      <ActionForm action={saveBikeAction} className="space-y-4">
        <input type="hidden" name="id" value={bike.id} />

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.makeLabel")}</span>
            <input required name="make" defaultValue={bike.make} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.modelLabel")}</span>
            <input required name="model" defaultValue={bike.model} className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.yearLabel")}</span>
            <input required name="year" type="number" min={1950} max={2100} defaultValue={bike.year} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.priceLabel")}</span>
            <input required name="price_eur" type="number" min={50} max={5000000} step="1" defaultValue={Math.round(bike.price_cents / 100)} className={inputCls} /></label>
        </div>

        <label className="text-sm block"><span className="text-body">{t(lang, "bikes.purchasePriceLabel")} <span className="text-body/60">{t(lang, "bikes.adminOnly")}</span></span>
          <input name="purchase_price_eur" type="number" min={0} max={5000000} step="0.01" defaultValue={purchasePriceCents === null ? "" : (purchasePriceCents / 100).toFixed(2)} className={inputCls} />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.mileageLabel")}</span>
            <input name="mileage" type="number" min={0} max={999999} defaultValue={bike.mileage} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.engineLabel")}</span>
            <input name="engine_cc" type="number" min={0} max={5000} defaultValue={bike.engine_cc ?? ""} className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.powerLabel")}</span>
            <input name="power_kw" type="number" step="0.1" min={0} max={500} defaultValue={bike.power_kw ?? ""} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.statusLabel")}</span>
            <select name="status" defaultValue={bike.status} className={inputCls}>
              <option value="available">{t(lang, "bikes.statusAvailable")}</option>
              <option value="reserved">{t(lang, "bikes.statusReserved")}</option>
              <option value="sold">{t(lang, "bikes.statusSold")}</option>
            </select></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.frameLabel")} <span className="text-body/60">{t(lang, "bikes.adminOnly")}</span></span>
            <input name="frame_number" defaultValue={bike.frame_number ?? ""} placeholder="bijv. JH4KA4630RC001234" className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.plateLabel")} <span className="text-body/60">{t(lang, "bikes.adminOnly")}</span></span>
            <input name="kenteken" defaultValue={bike.kenteken ?? ""} placeholder="bijv. 12-ABC-3" className={inputCls} /></label>
        </div>
        <p className="text-xs text-body/60">{t(lang, "bikes.framePlateNote")}</p>

        <BikeCategoryFields categories={activeCategories().map((c) => ({ id: c.id, label: c.label }))}
          fieldsByCategory={Object.fromEntries(activeCategories().map((c) => [String(c.id), allCategoryFields(c.id).filter((f) => f.active).map((f) => ({ field_key: f.field_key, label: f.label, type: f.type, required: f.required, unit: f.unit, options: f.options, sort_order: f.sort_order }))]))}
          values={getBikeFieldValues(bike.id)} initialCategoryId={(bike as { category_id?: number }).category_id} />

        <BikeOptions lang={lang} initial={getBikeOptions(bike.id)} />

        <label className="text-sm block"><span className="text-body">{t(lang, "bikes.descriptionLabel")}</span>
          <textarea name="description" rows={4} defaultValue={bike.description} className={inputCls + " resize-y"} />
        </label>

        <label className="text-sm block"><span className="text-body">{t(lang, "bikes.descriptionEnLabel")}</span>
          <textarea name="description_en" rows={2} defaultValue={getTranslation("bikes", bike.id, "description", "en") ?? ""} placeholder={t(lang, "bikes.descriptionEnPlaceholder")} className={inputCls + " resize-y"} />
        </label>

        <div className="flex gap-2 pt-2">
          <Button type="submit">{t(lang, "bikes.saveChanges")}</Button>
          <a href={absPath("/admin/bikes")} className="px-5 py-3 rounded-xl border border-edge text-body hover:text-white transition-colors">{t(lang, "bikes.back")}</a>
        </div>
      </ActionForm>

      {/* photos admin */}
      <details className="pt-2" open>
        <summary className="cursor-pointer text-sm text-body/70 hover:text-volt select-none">{t(lang, "bikes.managePhotos")} ({photos.length})</summary>
        <div className="mt-3">
          <PhotoManager bikeId={bike.id} currentPathIds={photos} />
        </div>
      </details>

      {/* Issue #99: derived timeline for this motorcycle — workshop jobs, invoices/credits and
          trade-in enquiries naming the kenteken. Permission-filtered server-side; every event
          links to the authoritative record. Auditability deferred (records stay immutable sources). */}
      <details className="pt-2" open data-testid={`bike-timeline-${bike.id}`}>
        <summary className="cursor-pointer text-sm text-body/70 hover:text-volt select-none">{t(lang, "timeline.cardTitle")}</summary>
        {(() => {
          const events = collectBikeTimeline(dbTimelineReaders(), bike.id, role, { kenteken: bike.kenteken });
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
