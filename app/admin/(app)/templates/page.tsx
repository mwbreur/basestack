import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth";
import { listJobTemplates, listTemplateItems, listCatalog, deleteJobTemplate } from "@/lib/db";
import { createTemplateAction, deleteTemplateAction, addTemplateItemAction, removeTemplateItemAction } from "./actions";
import { fmtAmount } from "@/lib/format";

export const metadata: Metadata = { title: "Jobtemplates — admin" };

import { inputCls, cardCls } from "@/lib/ui"; // Issue #24 §1 design-system primitives

/** Issue #23 §2: reusable job templates. Parts are catalogue references (price
 *  resolves at apply time); labor rows carry label/qty/price. Applying a template
 *  copies its items onto a service job in one transaction. */
export default async function TemplatesPage() {
  await requireAreaPage("settings"); // defense-in-depth: refuses to render even if middleware config drifts
  const templates = listJobTemplates();
  const catalog = listCatalog();

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">Jobtemplates</h1>
      <p className="text-sm text-body">
        Herbruikbare bundlediensten: onderdelen verwijzen naar de catalogue (de prijs wordt op het moment
        van toepassen op een job resolved) en arbeidsregels hebben hun eigen label, aantal en prijs.
        Een template toepassen op een job kopieert alle regels in één transactie.
      </p>

      {/* Create a template */}
      <form action={createTemplateAction} className={`${cardCls} space-y-3`}>
        <div className="font-display font-semibold text-white">Nieuw template</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm"><span className="text-body">Naam *</span>
            <input required name="name" maxLength={120} placeholder="bijv. APK-beurt + distributieketting" className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">Klant-gerichte omschrijving</span>
            <input name="description" maxLength={4000} placeholder="Wat ziet de klant terug op de factuur?" className={inputCls} /></label>
        </div>
        <button className="rounded-lg bg-volt-action px-3 py-1.5 text-sm font-medium text-black hover:opacity-90">Template aanmaken</button>
      </form>

      {templates.length === 0 && (
        <p className="text-sm text-body/60 italic">Nog geen templates — maak hierboven een template aan om onderdelen en arbeid bundled te kunnen toepassen op jobs.</p>
      )}

      {/* Per-template management cards */}
      {templates.map((t) => {
        const items = listTemplateItems(t.id);
        return (
          <div key={t.id} className={`${cardCls} space-y-3`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-display font-semibold text-white">{t.name}</div>
                {t.customer_description && <div className="text-sm text-body/70">{t.customer_description}</div>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="rounded-full border border-edge px-2 py-0.5 text-xs text-body">{t.item_count} {(t.item_count === 1 ? "item" : "items")}</span>
                <form action={deleteTemplateAction}>
                  <input type="hidden" name="id" value={t.id} />
                  <button className="rounded-lg border border-edge-strong px-2.5 py-1 text-xs text-body hover:text-white hover:border-red-500/40">Verwijderen</button>
                </form>
              </div>
            </div>

            {items.length > 0 && (
              <ul className="divide-y divide-edge rounded-lg border border-edge overflow-hidden">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
                    <span className="text-body">
                      {item.kind === "part" ? (
                        <>
                          <span className="text-white/90">{item.part_name ?? "(verdwenen onderdeel)"}</span>
                          <span className="text-body/60 ms-1">×{item.qty}</span>
                        </>
                      ) : (
                        <>
                          <span className="text-white/90">{item.label}</span>
                          <span className="text-body/60 ms-1">×{item.qty}</span>
                          {item.unit_price_cents > 0 && <span className="text-volt ms-1">({fmtAmount(item.unit_price_cents)})</span>}
                        </>
                      )}
                    </span>
                    <form action={removeTemplateItemAction}>
                      <input type="hidden" name="template_id" value={t.id} />
                      <input type="hidden" name="item_id" value={item.id} />
                      <button className="text-xs text-body/60 hover:text-red-400">verwijder</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}

            {/* Add items to this template: parts come from the catalogue, labor carries its own label/qty/price */}
            <div className="grid gap-2 sm:grid-cols-2">
              {catalog.length > 0 ? (
                <form action={addTemplateItemAction} className="flex gap-2">
                  <input type="hidden" name="template_id" value={t.id} />
                  <input type="hidden" name="kind" value="part" />
                  {itemSelect(catalog)}
                  <input type="number" name="qty" defaultValue={1} min={1} className="w-20 rounded-lg bg-ink border border-edge px-3 py-2 text-sm text-body focus:border-volt outline-none" />
                  <button className="rounded-lg bg-volt-action px-3 py-1.5 text-sm font-medium text-black hover:opacity-90">Onderdeel</button>
                </form>
              ) : (
                <p className="text-xs text-body/60 italic self-center">Catalog is nog leeg — voeg eerst onderdelen toe via Onderdelen Beheren.</p>
              )}
              <form action={addTemplateItemAction} className="flex gap-2">
                <input type="hidden" name="template_id" value={t.id} />
                <input type="hidden" name="kind" value="labor" />
                <input required name="label" placeholder="Arbeidsduur (bijv. 1 uur)" className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-sm text-body focus:border-volt outline-none" />
                <input type="number" name="qty" defaultValue={1} min={1} className="w-16 rounded-lg bg-ink border border-edge px-3 py-2 text-sm text-body focus:border-volt outline-none" />
                <input type="number" name="unit_price_cents" defaultValue={0} min={0} step={50} className="w-24 rounded-lg bg-ink border border-edge px-3 py-2 text-sm text-body focus:border-volt outline-none" />
                <button className="rounded-lg bg-volt-action px-3 py-1.5 text-sm font-medium text-black hover:opacity-90">Arbeid</button>
              </form>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function itemSelect(catalog: { id: number; name: string; price_cents: number }[]) {
  return (
    <select name="part_id" className="flex-1 rounded-lg bg-ink border border-edge px-3 py-2 text-sm text-body focus:border-volt outline-none">
      {catalog.map((c) => (
        <option key={c.id} value={c.id}>{c.name} ({fmtAmount(c.price_cents)})</option>
      ))}
    </select>
  );
}
