/** Issue #24 (§5) — curated accent palettes for the public site theme. Plain module (no "use client") so
 *  the server root layout and the client <ThemePresets /> picker share one source of truth. The layout
 *  replays the stored choice pre-hydration (same consent-read pattern as CookieNotice) to avoid a flash
 *  of the default palette on return visits. */
export const THEME_PRESET_KEY = "basestack.theme-preset";

export interface ThemePreset {
  label: string;
  volt: string;
  voltDim: string;
  /** Optional full token palette (CSS custom-property names → values) applied on top of the accents.
   *  The Showroom preview mirrors the owner-controlled [data-storefront-theme="showroom"] block in
   *  app/globals.css; the storefront layout itself stays classic — only the owner theme switch changes it. */
  palette?: Readonly<Record<string, string>>;
}

/** The five curated accents plus the full-palette Showroom preview. "default" is deliberately not listed
 *  here: choosing it clears the overrides (see components/ThemePresets.tsx and the boot script in app/layout.tsx). */
export const THEME_PRESETS: Record<string, ThemePreset> = {
  smaragd: { label: "Smaragd", volt: "#10b981", voltDim: "#059669" },
  amber:   { label: "Amber",   volt: "#f59e0b", voltDim: "#d97706" },
  cyaan:   { label: "Cyaan",   volt: "#06b6d4", voltDim: "#0e7490" },
  rose:    { label: "Rose",    volt: "#f43f5e", voltDim: "#be123c" },
  fuchsia: { label: "Fuchsia", volt: "#d946ef", voltDim: "#a21caf" },
  // Full-palette Showroom preview — same token values as the owner's showroom block in
  // lib/storefront-themes.ts + globals.css (electric sky-blue identity, distinct from classic's
  // violet). Contrast verified: white on volt-action #0369a1 ≈ 5.9:1, body #b6c2cf high.
  showroom: {
    label: "Showroom",
    volt: "#38bdf8",
    voltDim: "#0284c7",
    palette: {
      "--color-ink": "#0a0f16",
      "--color-panel": "#121a24",
      "--color-card": "#121a24",
      "--color-edge": "#2b3d52",
      "--color-volt-action": "#0369a1",
      "--color-body": "#b6c2cf",
    },
  },
};

/** Every CSS custom property a preset can touch: the two accent vars plus all palette keys. Used to
 *  fully restore stylesheet defaults when the visitor picks Standaard again. */
export const PRESET_VARS: readonly string[] = [
  "--color-volt",
  "--color-volt-dim",
  ...new Set(Object.values(THEME_PRESETS).flatMap((p) => Object.keys(p.palette ?? {}))),
];

/** Apply a preset's vars to an element's inline style (visitor preview = document.documentElement).
 *  Unknown/absent id → clear every preset var back to the stylesheet defaults. */
export function applyPreset(el: HTMLElement, id: string): void {
  const p = THEME_PRESETS[id];
  if (!p) {
    for (const v of PRESET_VARS) el.style.removeProperty(v);
    return;
  }
  // "important" so the visitor choice beats the owner overrides that layout.tsx renders as inline
  // --color-* vars on <body> — body-level declarations otherwise shadow html-level ones everywhere.
  el.style.setProperty("--color-volt", p.volt, "important");
  el.style.setProperty("--color-volt-dim", p.voltDim, "important");
  for (const [k, v] of Object.entries(p.palette ?? {})) el.style.setProperty(k, v, "important");
}