/** Issue #24 (§5) — curated accent palettes for the public site theme. Plain module (no "use client") so
 *  the server root layout and the client <ThemePresets /> picker share one source of truth. The layout
 *  replays the stored choice pre-hydration (same consent-read pattern as CookieNotice) to avoid a flash
 *  of the default palette on return visits. */
export const THEME_PRESET_KEY = "basestack.theme-preset";

export interface ThemePreset { label: string; volt: string; voltDim: string }

/** The five curated accents. "default" is deliberately not listed here: choosing it clears the
 *  overrides (see components/ThemePresets.tsx and the boot script in app/layout.tsx). */
export const THEME_PRESETS: Record<string, ThemePreset> = {
  smaragd: { label: "Smaragd", volt: "#10b981", voltDim: "#059669" },
  amber:   { label: "Amber",   volt: "#f59e0b", voltDim: "#d97706" },
  cyaan:   { label: "Cyaan",   volt: "#06b6d4", voltDim: "#0e7490" },
  rose:    { label: "Rose",    volt: "#f43f5e", voltDim: "#be123c" },
  fuchsia: { label: "Fuchsia", volt: "#d946ef", voltDim: "#a21caf" },
};
