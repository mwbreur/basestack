import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { activeCategories, allCategoryFields } from "@/lib/db";
import { BikeCategoryFields } from "@/components/BikeCategoryFields";
import { saveBikeAction } from "../actions";
import { absPath } from "@/lib/absPath";
import { ActionForm } from "@/components/ActionForm";
import { Button } from "@/components/ui";

export const metadata: Metadata = { title: "Nieuwe motor — admin" };

import { inputCls } from "@/lib/ui"; // Issue #24 §1: design-system primitives (single source of truth)

export default async function NewBikePage() {
  await requireAreaPage("vehicles"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="font-display text-2xl font-bold">Nieuwe motor</h1>

      <ActionForm action={saveBikeAction} className="space-y-4">
        <input type="hidden" name="id" value="" />

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">Merk *</span>
            <input required name="make" placeholder="bijv. Harley-Davidson" className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">Model *</span>
            <input required name="model" placeholder="bijv. Sportster Street 883" className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">Bouwjaar *</span>
            <input required name="year" type="number" min={1950} max={2100} placeholder={String(new Date().getFullYear())} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">Prijs (€) *</span>
            <input required name="price_eur" type="number" min={50} max={5000000} step="1" placeholder="2500" className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">Kilometerstand (km)</span>
            <input name="mileage" type="number" min={0} max={999999} placeholder="12000" className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">Motorinhoud (cc)</span>
            <input name="engine_cc" type="number" min={0} max={5000} placeholder="1200" className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">Vermogen (kW)</span>
            <input name="power_kw" type="number" step="0.1" min={0} max={500} placeholder="40" className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">Status</span>
            <select name="status" className={inputCls}>
              <option value="available">beschikbaar</option>
              <option value="reserved">gereserveerd</option>
              <option value="sold">verkocht</option>
            </select></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">Framenummer <span className="text-body/60">(admin only)</span></span>
            <input name="frame_number" placeholder="bijv. JH4KA4630RC001234" className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">Kenteken <span className="text-body/60">(admin only)</span></span>
            <input name="kenteken" placeholder="bijv. 12-ABC-3" className={inputCls} /></label>
        </div>
        <p className="text-xs text-body/60">Framenummer en kenteken zijn alleen zichtbaar in de admin en worden nooit op klantpagina&apos;s getoond.</p>

        <label className="text-sm block"><span className="text-body">Beschrijving</span>
          <textarea name="description" rows={4} placeholder={'bijv. „Instapklare motor met nieuwe banden en geldige APK tot 2027”…'} className={inputCls + " resize-y"} /></label>

        <label className="text-sm block"><span className="text-body">Description (EN, optioneel)</span>
          <textarea name="description_en" rows={2} placeholder="English description — optional override…" className={inputCls + " resize-y"} /></label>

        <BikeCategoryFields categories={activeCategories().map((c) => ({ id: c.id, label: c.label }))}
          fieldsByCategory={Object.fromEntries(activeCategories().map((c) => [String(c.id), allCategoryFields(c.id).filter((f) => f.active).map((f) => ({ field_key: f.field_key, label: f.label, type: f.type, required: f.required, unit: f.unit, options: f.options, sort_order: f.sort_order }))]))} />

        <label className="block cursor-pointer rounded-xl border-2 border-dashed border-edge hover:border-volt/60 transition-colors px-4 py-3 text-center text-sm text-body hover:text-volt">
          <input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" className="hidden" />
          Foto&apos;s toevoegen (max 6) — optioneel
        </label>

        <div className="flex gap-3">
          <Button type="submit">Opslaan</Button>
          <a href={absPath("/admin/bikes")} className="px-5 py-3 rounded-xl border border-edge text-body hover:text-white transition-colors">Annuleer</a>
        </div>
      </ActionForm>

      <p className="text-xs text-body/60">* Verplichte velden. Foto&apos;s kunnen direct bij het aanmaken worden toegevoegd (max 6).</p>
    </div>
  );
}