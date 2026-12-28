"use client";

import { useEffect, useState } from "react";
import { THEME_PRESETS, THEME_PRESET_KEY, applyPreset } from "@/lib/theme-presets";
import { t } from "@/lib/admin-i18n";

/** Owner request 2026-12-28: the preset row was cryptic — every button now carries a tooltip
 *  explaining exactly what it changes (accent colour only) and that it is a local preview, plus
 *  an explanatory note above the row in the Websitekleuren card. */
export function ThemePresets({ lang = "nl" }: { lang?: string }) {
  const [active, setActive] = useState("default");

  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_PRESET_KEY);
      if (stored && stored !== "default" && THEME_PRESETS[stored]) setActive(stored);
    } catch { /* private mode: keep the default highlight */ }
  }, []);

  const choose = (id: string) => {
    setActive(id);
    try { localStorage.setItem(THEME_PRESET_KEY, id); } catch {}
    applyPreset(document.documentElement, id);
  };

  const btn = (id: string, label: string, swatch?: { volt: string; voltDim: string }) => (
    <button key={id} type="button" aria-pressed={active === id} onClick={() => choose(id)}
      title={id === "default" ? t(lang, "colors.resetDesc") : `${label}: ${t(lang, "colors.presetDesc")}`}
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${active === id ? "border-volt text-volt" : "border-edge text-body hover:border-volt/60"}`}>
      {swatch && (
        <span aria-hidden className="h-4 w-4 flex-shrink-0 rounded-full border border-edge"
          style={{ background: swatch.volt, boxShadow: `inset 0 0 0 2px ${swatch.voltDim}` }} />
      )}
      {label}
    </button>
  );

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Kleurenthema">
      {btn("default", "Standaard")}
      {Object.entries(THEME_PRESETS).map(([id, p]) => btn(id, p.label, p))}
    </div>
  );
}