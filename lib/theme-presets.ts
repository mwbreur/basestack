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
  // Full-palette Showroom preview — same token values as the owner's showroom block. Surface and text
  // tokens flip too; contrast verified (white on volt-action #7538dc ≈ 6.4:1, body #c1bec8 high).
  showroom: {
    label: "Showroom",
    volt: "#b98aff",
    voltDim: "#6330c1",
    palette: {
      "--color-ink": "#0a090e",
      "--color-panel": "#18171e",
      "--color-card": "#18171e",
      "--color-edge": "#35333e",
      "--color-volt-action": "#7538dc",
      "--color-body": "#c1bec8",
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