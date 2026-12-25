import type { Metadata } from "next";
import Link from "next/link";
import { adminPackages, listCatalog, listBikes, getAdminLang } from "@/lib/db";
import { requireAreaPage } from "@/lib/auth";
import { ConfirmForm } from "@/components/ConfirmForm";
import { createPackageAction, updatePackageAction, setPackagePublishedAction, archivePackageAction, deletePackageAction, reorderPackagesAction } from "./actions";
import { fmtAmount } from "@/lib/format";
import { t } from "@/lib/admin-i18n";

export const metadata: Metadata = { title: "Pakketten — admin" };

import { inputCls, cardCls } from "@/lib/ui"; // Issue #24 §1: design-system primitives (single source of truth)

/** Issue #26: service package editor. Everything here is data (service_packages table) —
 *  nothing hardcoded; the public onderhoud page renders published entries at request time. */
export default async function PackagesPage() {
  const { username } = await requireAreaPage("settings"); // defense-in-depth: refuses to render even if middleware config drifts
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const rows = adminPackages(); // includes archived so operators can restore them
  const catalog = listCatalog();
  const bikes = listBikes().map((b) => ({ id: b.id, label: `${b.make} ${b.model} (${b.year})` }));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="font-display text-2xl font-bold">{t(lang, "packages.title")}</h1>
      <p className="text-sm text-body">
        {t(lang, "packages.intro")}
        <Link href="/onderhoud" className="text-volt hover:underline"> {t(lang, "packages.maintenanceHint")}</Link>.
      </p>

      {/* Create a package */}
      <form action={createPackageAction} className={`${cardCls} space-y-3`}>
        <div className="font-display font-semibold text-white">{t(lang, "packages.newSectionTitle")}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm"><span className="text-body">{t(lang, "packages.nameField")}</span>
            <input required name="name" maxLength={120} placeholder={t(lang, "packages.namePlaceholder")} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "packages.priceField")}</span>
            <input type="number" name="price_cents" min={0} step={50} defaultValue={0} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "packages.durationField")}</span>
            <input type="number" name="duration_minutes" min={1} max={600} step={5} placeholder={t(lang, "packages.durationPlaceholder")} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "packages.vatField")}</span>
            <select name="vat_rate" defaultValue="0.21" className={inputCls}>
              <option value="0.21">{t(lang, "packages.vatStandard")}</option>
              <option value="0.09">{t(lang, "packages.vatReduced")}</option>
              <option value="0.06">{t(lang, "packages.vatZero")}</option>
              <option value="0">0% (vrijgesteld)</option>
            </select></label>
        </div>
        <label className="text-sm"><span className="text-body">Omschrijving</span>
          <textarea name="description" rows={2} maxLength={4000} placeholder={t(lang, "packages.descriptionPlaceholder")} className={`${inputCls} resize-y`} /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm"><span className="text-body">Checkliststappen (één per regel)</span>
            <textarea name="checklist_steps" rows={3} placeholder={"Stap 1\nStap 2"} className={`${inputCls} resize-y`} /></label>
          <label className="text-sm"><span className="text-body">Aanbevolen arbeidsduur (min)</span>
            <input type="number" name="suggested_labor_minutes" min={1} max={600} step={5} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">Aanbevolen onderdeel</span>
            <select name="suggested_part_id" defaultValue="" className={inputCls}>
              <option value="">— geen —</option>
              {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} ({fmtAmount(c.price_cents)})</option>)}
            </select></label>
        </div>
        <div className="flex justify-end">
          <button className="rounded-xl bg-volt-action px-5 py-2 text-sm font-semibold text-black hover:bg-volt-dim transition-colors">{t(lang, "packages.create")}</button>
        </div>
      </form>

      {rows.length === 0 && <p className="text-sm text-body">{t(lang, "packages.empty")}</p>}

      {/* List of existing packages */}
      {rows.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold">{t(lang, "packages.existingTitle")}</h2>
          {rows.map((r) => (
            <article key={r.id} className={`${cardCls} ${r.archived ? "opacity-60" : ""}`}>
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-display text-lg font-semibold text-white">{r.name}</div>
                  <div className="text-xs text-body">
                    {r.price_cents > 0 ? fmtAmount(r.price_cents) : t(lang, "packages.freePrice")} ·{" "}
                    {r.duration_minutes ?? t(lang, "packages.noDuration")} · {t(lang, "packages.vatLabel")} {Math.round((r.vat_rate ?? 0.21) * 100)}% ·{" "}
                    <span className={r.published ? "text-emerald-400" : "text-yellow-400"}>{r.published ? t(lang, "packages.published") : t(lang, "packages.draft")}</span>
                    {r.archived && <span className="text-red-400"> {t(lang, "packages.archivedBadge")}</span>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.published ? (
                    <form action={setPackagePublishedAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="rounded-lg border border-edge px-3 py-1.5 text-xs text-body hover:bg-panel hover:text-white transition-colors">Declassificeer</button>
                    </form>
                  ) : (
                    <form action={setPackagePublishedAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="rounded-lg border border-volt/40 px-3 py-1.5 text-xs text-volt hover:bg-volt/10 transition-colors">Publiceer</button>
                    </form>
                  )}
                  {r.archived ? (
                    <form action={archivePackageAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="rounded-lg border border-edge px-3 py-1.5 text-xs hover:bg-panel transition-colors">Heractiveren</button>
                    </form>
                  ) : (
                    <ConfirmForm action={archivePackageAction} confirmMsg={`Archivering '${r.name}'? This hides it from the public list while retaining it for history.`}>
                      <button className="rounded-lg border border-edge px-3 py-1.5 text-xs hover:bg-panel transition-colors">Archiveren</button>
                    </ConfirmForm>
                  )}
                </div>
              </header>

              {r.description && <p className="text-sm text-body whitespace-pre-wrap">{r.description}</p>}

              {/* Editable fields — one form per package, every input an explicit patch target */}
              <details className="rounded-xl border border-edge/60 bg-ink/40 p-3">
                <summary className="cursor-pointer select-none text-sm text-body hover:text-white">Bewerken</summary>
                <form action={updatePackageAction} className="mt-3 space-y-3">
                  <input type="hidden" name="id" value={r.id} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm"><span className="text-body">Naam</span>
                      <input name="name" defaultValue={r.name} maxLength={120} className={inputCls} /></label>
                    <label className="text-sm"><span className="text-body">Prijs (cent)</span>
                      <input type="number" name="price_cents" min={0} step={50} defaultValue={r.price_cents} className={inputCls} /></label>
                    <label className="text-sm"><span className="text-body">Duur (minuten)</span>
                      <input type="number" name="duration_minutes" min={1} max={600} step={5} defaultValue={r.duration_minutes ?? ""} className={inputCls} /></label>
                    <label className="text-sm"><span className="text-body">BTW</span>
                      <input type="number" name="vat_rate" min={0} max={1} step={0.01} defaultValue={r.vat_rate ?? 0.21} className={inputCls} /></label>
                  </div>
                  <label className="text-sm"><span className="text-body">Omschrijving</span>
                    <textarea name="description" rows={2} maxLength={4000} defaultValue={r.description ?? ""} className={`${inputCls} resize-y`} /></label>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-sm"><span className="text-body">Checkliststappen (één per regel)</span>
                      <textarea name="checklist_steps" rows={4} defaultValue={(JSON.parse(r.checklist_steps || "[]") as string[]).join("\n")} placeholder={"Stap 1\nStap 2"} className={`${inputCls} resize-y`} /></label>
                    <label className="text-sm"><span className="text-body">Aanbevolen arbeidsduur (min)</span>
                      <input type="number" name="suggested_labor_minutes" min={1} max={600} step={5} defaultValue="" placeholder={t(lang, "packages.suggestedLaborPlaceholder")} className={inputCls} /></label>
                    <label className="text-sm"><span className="text-body">Aanbevolen onderdeel</span>
                      <select name="suggested_part_id" defaultValue={r.suggested_part_id ?? ""} className={inputCls}>
                        <option value="">— geen —</option>
                        {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} ({fmtAmount(c.price_cents)})</option>)}
                      </select></label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Link href="/admin/packages" className="rounded-lg border border-edge px-3 py-1.5 text-xs text-body hover:text-white transition-colors">Annuleren</Link>
                    <button className="rounded-lg bg-volt-action px-4 py-1.5 text-sm font-semibold text-black hover:bg-volt-dim transition-colors">Opslaan</button>
                  </div>
                </form>
              </details>

              {(r.checklist_steps?.length ?? 0) > 0 && (
                <div className="rounded-xl border border-edge/60 bg-ink/40 p-3 text-sm">
                  <div className="text-xs font-semibold uppercase tracking-wide text-body">Checklist</div>
                  <ol className="mt-1 list-decimal space-y-1 ps-5 text-body">
                    {(JSON.parse(r.checklist_steps || "[]") as string[]).map((s, i) => <li key={i}>{s}</li>)}
                  </ol>
                </div>
              )}
            </article>
          ))}

          {/* reorder form */}
          <form action={reorderPackagesAction} className={`${cardCls} space-y-3`}>
            <div className="text-sm text-body">Volgorde aanpassen: sleep niet nodig — vul de id&#39;s in als kommaGescheiden lijst (eerste item = bovenaan).</div>
            <input name="order" defaultValue={rows.map((r) => r.id).join(",")} className={inputCls} />
            <div className="flex justify-end">
              <button className="rounded-lg border border-edge px-4 py-1.5 text-sm hover:bg-panel transition-colors">Volgorde opslaan</button>
            </div>
          </form>
        </section>
      )}

      {/* bikes that already have packages, for cross-linking */}
      {bikes.length > 0 && (
        <p className="text-xs text-body/60">
          {bikes.length} motor{bikes.length === 1 ? "" : "en"} in voorraad —{" "}
          <Link href="/admin/bikes" className="text-volt hover:underline">pakketten aan hun removal history koppelen</Link>{" "}
          is een latere stap (zie issue #26 follow-up).
        </p>
      )}
    </div>
  );
}
