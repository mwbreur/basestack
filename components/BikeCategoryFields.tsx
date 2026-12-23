"use client";

import { useState } from "react";

export interface CategoryFieldDef {
  field_key: string; label: string; type: string; required: number; unit: string; options: string; sort_order: number;
}

/** Issue #27: category picker + per-category spec fields for the bike editor.
 *  Field definitions are server-fetched data (never hardcoded); this component only decides
 *  which inputs exist based on the chosen category, so the form submits exactly the values
 *  belonging to that category's active field definitions. */
export function BikeCategoryFields(props: {
  categories: { id: number; label: string }[];
  fieldsByCategory: Record<string, CategoryFieldDef[]>;
  values?: Record<string, string>;
  initialCategoryId?: number;
}) {
  const { categories, fieldsByCategory, values, initialCategoryId } = props;
  const [categoryId, setCategoryId] = useState<number>(initialCategoryId ?? Number(categories[0]?.id ?? 0));
  const defList = fieldsByCategory[String(categoryId)] ?? [];

  if (categories.length === 0) {
    return <p className="text-sm text-body/70">Nog geen categorieën — maak eerst een category aan in Beheer → Categorieën.</p>;
  }

  const inputCls = "w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white placeholder:text-body/50 focus:border-volt outline-none";

  return (
    <div className="space-y-4">
      {/* Hidden select carries the chosen category id with the form; visible buttons below
          drive the state so touch screens get the same control. */}
      <select name="category_id" value={categoryId} onChange={() => {}} className="hidden" aria-hidden="true" tabIndex={-1}>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      <div className="space-y-2">
        <span className="text-sm text-body">Categorie *</span>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategoryId(c.id)}
              className={"rounded-lg border px-3 py-1.5 text-sm transition-colors " + (categoryId === c.id ? "border-volt bg-volt/10 text-white" : "border-edge text-body hover:text-white")}>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {defList.length > 0 && (
        <div className="space-y-3 rounded-xl border border-edge/60 bg-ink/40 p-3">
          {defList.map((f) => {
            const val = values?.[f.field_key] ?? "";
            const req = f.required === 1;
            const name = "cf_" + f.field_key;
            let control;
            if (f.type === "boolean") {
              control = <select name={name} defaultValue={val}><option value="">—</option><option value="1">Ja</option><option value="0">Nee</option></select>;
            } else if (f.type === "select") {
              const opts = JSON.parse(f.options || "[]") as string[];
              control = <select name={name} required={req} defaultValue={val}><option value="">— kies —</option>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select>;
            } else if (f.type === "date") {
              control = <input type="date" name={name} required={req} defaultValue={val} />;
            } else if (f.type === "number") {
              control = <input type="number" name={name} required={req} defaultValue={val} />;
            } else {
              control = <input type="text" name={name} required={req} defaultValue={val} />;
            }
            return (
              <label key={f.field_key} className="block text-sm">
                <span className="text-body">{f.label}{req ? " *" : ""}{f.unit ? <span className="text-body/60"> ({f.unit})</span> : null}</span>
                {control}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
