"use client";
import { useState } from "react";
import { km, lowerMessage } from "@/lib/mileage";
import { inputCls } from "@/lib/ui";

export function ReadingFields({
  lang,
  previous,
  initial,
  unit = "km",
  bike = false,
  linkedLater = false,
}: {
  lang: string;
  previous?: number;
  initial?: number | null;
  unit?: string;
  bike?: boolean;
  linkedLater?: boolean;
}) {
  const en = lang === "en";
  const [value, setValue] = useState(initial?.toString() ?? "");
  const [scale, change] = useState(unit);
  const lower =
    previous !== undefined &&
    value !== "" &&
    km(Number(value), scale) < previous &&
    (linkedLater || Number(value) !== initial || unit !== scale);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1">
          {en ? "Odometer" : "Kilometerstand"}
          <input
            name={bike ? "mileage" : "reading"}
            type="number"
            min={0}
            step={1}
            max={9999999}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            required={initial != null}
            className={inputCls}
          />
        </label>
        <select
          aria-label={en ? "Distance unit" : "Afstandseenheid"}
          className="rounded-xl border border-edge bg-panel text-white px-2 py-2"
          name={bike ? "mileage_unit" : "unit"}
          value={scale}
          onChange={(e) => change(e.target.value)}
        >
          <option>km</option>
          <option>mi</option>
        </select>
      </div>
      {previous !== undefined && (
        <p className="text-xs text-body">
          {en ? "Last reading" : "Laatste stand"} ·{" "}
          {previous.toLocaleString(en ? "en-GB" : "nl-NL")} km
        </p>
      )}
      {lower && (
        <label className="block text-amber-300">
          {lowerMessage(lang)}
          <input
            className={inputCls}
            name="reading_reason"
            required
            maxLength={300}
            pattern=".*\S.*"
            placeholder={en ? "Reason for correction" : "Reden voor correctie"}
          />
        </label>
      )}
    </div>
  );
}
