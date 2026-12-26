"use client";

import { useState } from "react";

/** Inkoopprijs input + VAT direction checkbox. Some articles are bought incl. btw, others
 *  excl.: checking the box means the entered amount IS the incl. price (lib/db.ts then derives
 *  the excl. amount), unchecked it is the excl. price (the incl. amount gets derived). The
 *  caption follows the toggle so the number's meaning is always spelled out. */
export default function BuyVatField({
  labelExcl,
  labelIncl,
  checkboxLabel,
  initialIncl = false,
  defaultValue,
  compact = false,
}: {
  labelExcl: string;
  labelIncl: string;
  checkboxLabel: string;
  initialIncl?: boolean;
  defaultValue?: string | number;
  compact?: boolean;
}) {
  const [incl, setIncl] = useState(initialIncl);
  // Local styling only — lib/ui.ts stays the single source of truth for the canonical
  // primitives (design-token drift guard); this field deliberately matches the parts-page look.
  const fieldBox = compact
    ? "w-full text-xs rounded-lg bg-ink border border-edge px-2 py-1.5 text-white focus:border-volt outline-none"
    : "w-full rounded-lg bg-ink border border-edge px-3 py-2 text-white text-sm focus:border-volt outline-none";
  return (
    <div className="block min-w-0">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-widest text-body/60">
        {incl ? labelIncl : labelExcl}
      </span>
      <input name="buy_price" type="number" step="0.01" min="0" defaultValue={defaultValue} className={fieldBox} />
      <label className="mt-1 flex w-fit cursor-pointer select-none items-center gap-1.5 text-[11px] text-body/70 hover:text-body transition-colors">
        <input
          type="checkbox"
          name="buy_vat_incl"
          checked={incl}
          onChange={(e) => setIncl(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-edge bg-ink accent-volt"
        />
        {checkboxLabel}
      </label>
    </div>
  );
}