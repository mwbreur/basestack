"use client";

import { useEffect, useState } from "react";
import { THEME_PRESETS, THEME_PRESET_KEY, type ThemePreset } from "@/lib/theme-presets";

/** Issue #24 (§5) — visitor-facing accent palette picker. Persists the choice in localStorage
 *  (mirroring CookieNotice's consent pattern: state settles in a mount effect, never during SSR) and
 *  overrides --color-volt/--color-volt-dim on <html> so every bg-volt/text-volt utility follows live.
 *  app/layout.tsx replays the stored preset pre-hydration so reloads never flash the default palette. */
export function ThemePresets() {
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
    const s = document.documentElement.style;
    const p = THEME_PRESETS[id];
    if (p) { s.setProperty("--color-volt", p.volt); s.setProperty("--color-volt-dim", p.voltDim); }
    else { s.removeProperty("--color-volt"); s.removeProperty("--color-volt-dim"); }
  };

  const btn = (id: string, label: string, swatch?: ThemePreset) => (
    <button key={id} type="button" aria-pressed={active === id} onClick={() => choose(id)}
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
