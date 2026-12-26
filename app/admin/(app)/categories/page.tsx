import type { Metadata } from "next";
import { requireAreaPage, currentUser } from "@/lib/auth"; // Issue #77: page-level area guard
import { db, listCategories, allCategoryFields, getAdminLang } from "@/lib/db";
import { ConfirmForm } from "@/components/ConfirmForm";
import {
  createCategoryAction, setCategoryArchivedAction, deleteCategoryAction, setCategorySortAction,
  upsertFieldDefinitionAction, setFieldActiveAction, archiveFieldAction, deleteFieldDefinitionAction,
} from "./actions";

// Issue #41: the browser-tab title follows the admin's UI language.
export async function generateMetadata(): Promise<Metadata> {
  const u = await currentUser();
  return { title: t(getAdminLang(u?.username ?? ""), "meta.categories") };
}

import { inputCls, cardCls, labelCls } from "@/lib/ui"; // Issue #24 §1: design-system primitives (single source of truth)
import { t } from "@/lib/admin-i18n";

/** Issue #27: admin CRUD for vehicle categories + per-category spec-field definitions.
 *  Everything is data (vehicle_categories / bike_category_fields), nothing here is hardcoded —
 *  the public inventory and the bike editor read these tables at request time. */
export default async function CategoriesPage() {
  const { username } = await requireAreaPage("vehicles"); // Issue #77: deny-by-default page guard (nav hiding is UX only)
  const lang = getAdminLang(username); // Issue #62: per-admin language for UI strings
  const categories = listCategories({ includeArchived: true });
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{t(lang, "categories.title")}</h1>
      <p className="text-sm text-body">
        {t(lang, "categories.intro")}
      </p>

      {/* Create a category */}
      <form action={createCategoryAction} className={`${cardCls} flex flex-wrap items-end gap-3`}>
        <div className="flex-1 min-w-40"><span className={labelCls}>{t(lang, "categories.slugLabel")}</span>
          <input required name="slug" placeholder={t(lang, "categories.slugPlaceholder")} className={inputCls} /></div>
        <div className="flex-1 min-w-40"><span className={labelCls}>{t(lang, "categories.labelLabel")}</span>
          <input required name="label" placeholder={t(lang, "categories.labelPlaceholder")} className={inputCls} /></div>
        <div className="w-24"><span className={labelCls}>{t(lang, "categories.sortLabel")}</span>
          <input name="sort_order" type="number" defaultValue={0} className={inputCls} /></div>
        <button className="rounded-xl bg-volt-action px-4 py-2 text-sm font-semibold text-black hover:brightness-110">{t(lang, "categories.create")}</button>
      </form>

      {categories.length === 0 && <p className="text-sm text-body">{t(lang, "categories.empty")}</p>}

      {categories.map((cat) => {
        const used = catCount(cat.id);
        const fields = allCategoryFields(cat.id); // incl. archived — admins must see and be able to restore
        return (
          <section key={cat.id} className={`${cardCls} ${cat.archived ? "opacity-60" : ""}`}>
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold">{cat.label} {cat.archived && <span className="text-xs text-red-400">{t(lang, "categories.archivedBadge")}</span>}</div>
                <div className="text-xs text-body">slug: <code>{cat.slug}</code> · {used} bike{used === 1 ? "" : "s"} · sort {cat.sort_order}</div>
              </div>
              <form action={setCategoryArchivedAction} className="flex gap-2">
                <input type="hidden" name="id" value={cat.id} />
                <input type="hidden" name="archived" value={cat.archived ? "0" : "1"} />
                <button className="rounded-lg border border-edge px-3 py-1.5 text-xs hover:bg-panel">
                  {cat.archived ? t(lang, "categories.reactivate") : t(lang, "categories.archiveButton")}
                </button>
              </form>
              {used === 0 && (
                <ConfirmForm action={deleteCategoryAction} confirmMsg={`Delete category '${cat.label}'? This cannot be undone.`}>
                  <input type="hidden" name="id" value={cat.id} />
                  <button className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10">{t(lang, "categories.delete")}</button>
                </ConfirmForm>
              )}
            </header>

            {/* Sort order — re-number the display order of categories from the admin list */}
            <form action={setCategorySortAction} className="flex flex-wrap items-center gap-2 text-xs">
              <input type="hidden" name="id" value={cat.id} />
              <span className="text-body">{t(lang, "categories.sortOrder")}:</span>
              <input name="sort_order" type="number" defaultValue={cat.sort_order} className="w-20 rounded-lg border border-edge bg-panel px-2 py-1" />
              <button className="rounded-lg border border-edge px-2 py-1 hover:bg-panel">{t(lang, "categories.save")}</button>
            </form>

            {/* Field definitions for this category */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-body uppercase tracking-wide">{t(lang, "categories.specFields")} ({fields.filter((f) => f.active).length} {t(lang, "categories.activeCount")} / {fields.length} {t(lang, "categories.totalCount")})</div>
              {fields.length === 0 && <p className="text-xs text-body/60">{t(lang, "categories.noFields")}</p>}
              {fields.map((f) => (
                <div key={f.id} className={`flex flex-wrap items-center gap-3 rounded-xl border border-edge px-3 py-2 ${f.active ? "" : "opacity-50"}`}>
                  <span className="text-sm">
                    <span className="text-body">`{f.field_key}`</span> — {f.label}{" "}
                    <span className="text-xs text-body/60">({f.type}{f.unit ? `, ${f.unit}` : ""}{f.required ? ", " + t(lang, "common.required") : ""}{!f.active && ", " + t(lang, "categories.archivedSuffix")})</span>
                  </span>
                  <div className="ml-auto flex gap-2">
                    {!f.active && (
                      <form action={setFieldActiveAction}>
                        <input type="hidden" name="id" value={f.id} />
                        <input type="hidden" name="active" value="1" />
                        <button className="rounded-lg border border-edge px-2 py-1 text-xs hover:bg-panel">{t(lang, "categories.unarchive")}</button>
                      </form>
                    )}
                    <ConfirmForm action={archiveFieldAction} confirmMsg={`Archive field '${f.label}'? The field is hidden everywhere, but stored values are preserved — you can restore it by re-activating. This is non-destructive.`}>
                      <input type="hidden" name="id" value={f.id} />
                      <button className="rounded-lg border border-edge px-2 py-1 text-xs hover:bg-panel">{t(lang, "categories.archiveButton")}</button>
                    </ConfirmForm>
                    {!f.active && (
                      <ConfirmForm action={deleteFieldDefinitionAction} confirmMsg={`Delete field '${f.label}'? This cannot be undone. The field is only removable when no stored values exist (archive it instead).`}>
                        <input type="hidden" name="id" value={f.id} />
                        <button className="rounded-lg border border-red-500/40 px-2 py-1 text-xs text-red-300 hover:bg-red-500/10">{t(lang, "categories.deleteField")}</button>
                      </ConfirmForm>
                    )}
                  </div>
                </div>
              ))}
              <details className="rounded-xl border border-dashed border-edge/60 px-3 py-2">
                <summary className="cursor-pointer text-xs text-body">{t(lang, "categories.newField")}</summary>
                <form action={upsertFieldDefinitionAction} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-[1fr_2fr_2fr_1fr]">
                  <input required name="field_key" placeholder={t(lang, "categories.fieldKeyPlaceholder")} className={inputCls} />
                  <input required name="label" placeholder={t(lang, "categories.fieldLabelPlaceholder")} className={inputCls} />
                  <input name="options" placeholder={t(lang, "categories.optionsPlaceholder")} className={inputCls} />
                  <div className="flex gap-2">
                    <select name="type" defaultValue="text" className={inputCls}><option>text</option><option>number</option><option>date</option><option>boolean</option><option>select</option></select>
                    <input name="unit" placeholder={t(lang, "categories.unitPlaceholder")} className={inputCls} />
                  </div>
                  <div className="flex gap-2">
                    <label className="flex items-center gap-1 text-xs text-body"><input type="checkbox" name="required" defaultChecked /> {t(lang, "common.required")}</label>
                    <input name="sort_order" type="number" defaultValue={0} className="w-20 rounded-lg border border-edge bg-panel px-2 py-1 text-xs" />
                  </div>
                  <div className="flex justify-end gap-2">
                    <input type="hidden" name="category_id" value={cat.id} />
                    <button className="rounded-lg bg-volt-action px-3 py-1.5 text-xs font-semibold text-black hover:brightness-110">{t(lang, "categories.addField")}</button>
                  </div>
                </form>
              </details>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function catCount(categoryId: number): number {
  const row = db.prepare("SELECT COUNT(*) n FROM bikes WHERE category_id = ?").get(categoryId) as { n: number };
  return row.n; // live count per render — the "used" badge must reflect reality right after a delete
}
