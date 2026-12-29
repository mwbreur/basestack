"use client";
import { useState } from "react";
import { t, type AdminLang } from "@/lib/admin-i18n";
import { firstYear, yearMessage, makeKey } from "@/lib/intake";
import { inputCls } from "@/lib/ui";

export function BikeIdentity({
  lang,
  make,
  model,
  models,
  brands,
}: {
  lang: AdminLang;
  make?: string;
  model?: string;
  models: { make: string; model: string }[];
  brands: string[];
}) {
  const en = lang === "en";
  const [brand, select] = useState(
    brands.find((b) => makeKey(b) === makeKey(make ?? "")) ?? "",
  );
  const other = brand === "+";
  const suggestions = [
    ...new Set(
      models
        .filter((m) => makeKey(m.make) === makeKey(brand))
        .map((m) => m.model),
    ),
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <label className="text-sm text-body">
          {t(lang, "bikes.makeLabel")}
          <select
            name={other ? "make_choice" : "make"}
            required
            className={inputCls}
            value={brand}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">{en ? "Select make" : "Kies merk"}</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
            <option value="+">{en ? "+ Add make" : "+ Merk toevoegen"}</option>
          </select>
        </label>
        {other && (
          <label className="block text-sm text-body">
            {en ? "New make" : "Nieuw merk"}
            <input
              name="make"
              required
              maxLength={80}
              className={inputCls}
              autoFocus
            />
            <span className="text-xs">
              {en
                ? "Added to the list when you save."
                : "Na opslaan beschikbaar in de lijst."}
            </span>
          </label>
        )}
      </div>
      <label className="min-w-0 text-sm text-body">
        {t(lang, "bikes.modelLabel")}
        <input
          required
          name="model"
          defaultValue={model ?? ""}
          list="known-models"
          placeholder={t(lang, "bikes.modelPlaceholder")}
          className={inputCls}
        />
        <datalist id="known-models">
          {suggestions.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
    </div>
  );
}
export function ProductionYear({
  lang,
  year,
  max,
}: {
  lang: AdminLang;
  year?: number;
  max: number;
}) {
  const valid =
    year != null && year >= firstYear && year <= max && Number.isInteger(year);
  const [error, set] = useState(year != null && !valid);
  return (
    <label className="text-sm text-body min-w-0">
      {t(lang, "bikes.yearLabel")}
      <select
        name="year"
        required
        className={inputCls}
        defaultValue={valid ? year : ""}
        onInvalid={() => set(true)}
        onChange={(e) => set(!e.target.value)}
      >
        <option value="">
          {lang === "en" ? "Select year" : "Kies bouwjaar"}
        </option>
        {Array.from({ length: max - firstYear + 1 }, (_, i) => (
          <option key={max - i} value={max - i}>
            {max - i}
          </option>
        ))}
      </select>
      {error && (
        <span className="text-red-300" role="alert">
          {yearMessage(lang, max)}
        </span>
      )}
    </label>
  );
}
