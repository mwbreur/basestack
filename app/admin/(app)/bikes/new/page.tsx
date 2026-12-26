import { BikeOptions } from "../BikeOptions";
import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth"; // Issue #77: page-level area guard
import { activeCategories, allCategoryFields, getAdminLang } from "@/lib/db";
import { BikeCategoryFields } from "@/components/BikeCategoryFields";
import { saveBikeAction } from "../actions";
import { absPath } from "@/lib/absPath";
import { ActionForm } from "@/components/ActionForm";
import { Button } from "@/components/ui";

export const metadata: Metadata = { title: "Nieuwe motor — admin" };

import { inputCls } from "@/lib/ui"; // Issue #24 §1: design-system primitives (single source of truth)
import { t } from "@/lib/admin-i18n";

export default async function NewBikePage() {
  const { username } = await requireAreaPage("vehicles"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{t(lang, "bikes.newTitle")}</h1>

      <ActionForm action={saveBikeAction} className="space-y-4">
        <input type="hidden" name="id" value="" />

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.makeLabel")}</span>
            <input required name="make" placeholder={t(lang, "bikes.makePlaceholder")} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.modelLabel")}</span>
            <input required name="model" placeholder={t(lang, "bikes.modelPlaceholder")} className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.yearLabel")}</span>
            <input required name="year" type="number" min={1950} max={2100} placeholder={String(new Date().getFullYear())} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.priceLabel")}</span>
            <input required name="price_eur" type="number" min={50} max={5000000} step="1" placeholder={t(lang, "bikes.pricePlaceholder")} className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.mileageLabel")}</span>
            <input name="mileage" type="number" min={0} max={999999} placeholder={t(lang, "bikes.mileagePlaceholder")} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.engineLabel")}</span>
            <input name="engine_cc" type="number" min={0} max={5000} placeholder={t(lang, "bikes.enginePlaceholder")} className={inputCls} /></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.powerLabel")}</span>
            <input name="power_kw" type="number" step="0.1" min={0} max={500} placeholder={t(lang, "bikes.powerPlaceholder")} className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.statusLabel")}</span>
            <select name="status" className={inputCls}>
              <option value="available">{t(lang, "bikes.statusAvailable")}</option>
              <option value="reserved">{t(lang, "bikes.statusReserved")}</option>
              <option value="sold">{t(lang, "bikes.statusSold")}</option>
            </select></label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.frameLabel")} <span className="text-body/60">{t(lang, "bikes.adminOnly")}</span></span>
            <input name="frame_number" placeholder="bijv. JH4KA4630RC001234" className={inputCls} /></label>
          <label className="text-sm"><span className="text-body">{t(lang, "bikes.plateLabel")} <span className="text-body/60">{t(lang, "bikes.adminOnly")}</span></span>
            <input name="kenteken" placeholder="bijv. 12-ABC-3" className={inputCls} /></label>
        </div>
        <p className="text-xs text-body/60">{t(lang, "bikes.framePlateNote")}</p>

        <BikeOptions lang={lang} initial={[]} />

        <label className="text-sm block"><span className="text-body">{t(lang, "bikes.descriptionLabel")}</span>
          <textarea name="description" rows={4} placeholder={t(lang, "bikes.descriptionPlaceholder")} className={inputCls + " resize-y"} /></label>

        <label className="text-sm block"><span className="text-body">{t(lang, "bikes.descriptionEnLabel")}</span>
          <textarea name="description_en" rows={2} placeholder={t(lang, "bikes.descriptionEnPlaceholder")} className={inputCls + " resize-y"} /></label>

        <BikeCategoryFields categories={activeCategories().map((c) => ({ id: c.id, label: c.label }))}
          fieldsByCategory={Object.fromEntries(activeCategories().map((c) => [String(c.id), allCategoryFields(c.id).filter((f) => f.active).map((f) => ({ field_key: f.field_key, label: f.label, type: f.type, required: f.required, unit: f.unit, options: f.options, sort_order: f.sort_order }))]))} />

        <label className="block cursor-pointer rounded-xl border-2 border-dashed border-edge hover:border-volt/60 transition-colors px-4 py-3 text-center text-sm text-body hover:text-volt">
          <input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" className="hidden" />
          Foto&apos;s toevoegen (max 6) — optioneel
        </label>

        <div className="flex gap-3">
          <Button type="submit">{t(lang, "bikes.save")}</Button>
          <a href={absPath("/admin/bikes")} className="px-5 py-3 rounded-xl border border-edge text-body hover:text-white transition-colors">{t(lang, "bikes.cancel")}</a>
        </div>
      </ActionForm>

      <p className="text-xs text-body/60">{t(lang, "bikes.requiredNote")}</p>
    </div>
  );
}