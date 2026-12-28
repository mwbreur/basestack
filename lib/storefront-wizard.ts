/**
 * Storefront Appearance Customizer — single clean config schema for the guided 5-step wizard
 * (Admin ▸ Settings ▸ Website-instellingen). Plain module: no "use client", no lib/db import,
 * so scripts and the admin UI can both validate against it without a server.
 *
 * The wizard edits LOCAL DRAFT state; publishing writes through to the EXISTING settings keys
 * (storefront_theme bridge, fx_* fields, theme_* overrides) plus the new layout_* keys below —
 * one source of truth, no parallel storage for values the public site already reads.
 */
import { FX_DEFAULTS, FX_FIELDS, sanitizeFx, type StorefrontFxConfig } from "./storefront-playground";

/* ── Layout options (step 5) — new settings keys, consumed via <body> data attributes ─────── */

export const LAYOUT_HEADER_VALUES = ["split", "centered", "minimal"] as const;
export type LayoutHeader = (typeof LAYOUT_HEADER_VALUES)[number];

export const LAYOUT_GRID_VALUES = [2, 3, 4, "editorial"] as const;
export type LayoutGrid = (typeof LAYOUT_GRID_VALUES)[number];

export const LAYOUT_CONTAINER_VALUES = ["compact", "standard", "wide"] as const;
export type LayoutContainer = (typeof LAYOUT_CONTAINER_VALUES)[number];

export const LAYOUT_RADIUS_VALUES = ["sharp", "rounded", "pill"] as const;
export type LayoutRadius = (typeof LAYOUT_RADIUS_VALUES)[number];

/** Item display style (step 4) — how the home page renders inventory. Legacy baseline = the band,
 * so sites that never published keep shipping the marquee until the owner chooses otherwise. */
export const DISPLAY_VALUES = ["standard", "marquee", "customFx"] as const;
export type ItemDisplay = (typeof DISPLAY_VALUES)[number];

/** Custom palette (step 3, custom tab) — the five owner-override keys with a proven live path
 * through app/layout.tsx inline <body> vars (accent is the fifth bar: action-button colour). */
export interface CustomPalette {
  ink: string;      // page background      → theme_ink    → --color-ink
  panel: string;    // card surface         → theme_panel  → --color-panel
  edge: string;     // borders              → theme_edge   → --color-edge
  volt: string;     // accent/links/focus   → theme_volt   → --color-volt
  accent: string;   // action buttons       → theme_accent → --color-volt-action
}

export interface WizardLayoutConfig {
  header: LayoutHeader;
  grid: LayoutGrid;          // product/news grid column count (mobile falls back to 1 via layoutMobileCols)
  mobileCols: 1 | 2;
  container: LayoutContainer;
  radius: LayoutRadius;
}

/** The full wizard output — one clean JSON object, bindable to the publish API. */
export interface WizardConfig {
  themeId: string;                       // step 1: "" = classic default
  /** Step 2 — brand assets. The four picks are DRAFT state (owner request 2026-12-29): choosing an
   *  image here rides the preview cookie in realtime and only becomes public on "Publiceren"
   *  (publish writes brand_logo/brand_favicon/brand_hero/brand_footer). "" = no pick → the public
   *  site falls back to whatever Huisstijl/bundled defaults provide. Files themselves persist on
   *  upload (same pipeline as the Huisstijl card) — only the SELECTION is gated by publish. */
  assets: { logoWidth: number; logo: string; favicon: string; hero: string; footer: string };
  colors: { mode: "preset" | "custom"; custom: CustomPalette };
  effects: StorefrontFxConfig & { motionOff: boolean };
  display: ItemDisplay;                        // step 4: home inventory rendering — band vs grid (fx_display)
  layout: WizardLayoutConfig;
}

export const LAYOUT_DEFAULTS: WizardLayoutConfig = {
  header: "split",
  grid: 3,
  mobileCols: 1,
  container: "standard",
  radius: "rounded",
};

export function wizardDefaults(themeId = ""): WizardConfig {
  return {
    themeId,
    assets: { logoWidth: 160, logo: "", favicon: "", hero: "", footer: "" },
    colors: { mode: "preset", custom: { ink: "#0b0b0d", panel: "#16161a", edge: "#27272e", volt: "#8b5cf6", accent: "#7c3aed" } },
    effects: { ...FX_DEFAULTS, motionOff: false },
    display: "marquee",
    layout: { ...LAYOUT_DEFAULTS },
  };
}

/* ── validators (never throw — garbage falls back to defaults) ────────────────────────────── */

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Brand-image rel validator (shape only — NO filesystem access; this module stays plain/serverless).
 *  A pick must look like `<brand-dir>/<file>` inside uploads/. Consumption points (publish action,
 *  preview rendering) additionally verify existence via isBrandMediaRel from lib/uploads. */
export function sanitizeAssetRel(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s || s.length > 300 || !s.startsWith("brand/") || s.includes("..") || s.includes("\0")) return "";
  return s;
}

function pick<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

export function sanitizePalette(raw: unknown): CustomPalette {
  const r = (raw ?? {}) as Record<string, unknown>;
  const d = wizardDefaults().colors.custom;
  return {
    ink: HEX_RE.test(String(r.ink ?? "")) ? String(r.ink) : d.ink,
    panel: HEX_RE.test(String(r.panel ?? "")) ? String(r.panel) : d.panel,
    edge: HEX_RE.test(String(r.edge ?? "")) ? String(r.edge) : d.edge,
    volt: HEX_RE.test(String(r.volt ?? "")) ? String(r.volt) : d.volt,
    accent: HEX_RE.test(String(r.accent ?? "")) ? String(r.accent) : d.accent,
  };
}

export function sanitizeLayout(raw: unknown): WizardLayoutConfig {
  const r = (raw ?? {}) as Record<string, unknown>;
  // Settings arrive as strings ("4"); the allowed set mixes numbers and one string — normalize first.
  const grid = r.grid === "editorial" ? "editorial" : Number(r.grid);
  return {
    header: pick(r.header, LAYOUT_HEADER_VALUES, LAYOUT_DEFAULTS.header),
    grid: pick(grid, LAYOUT_GRID_VALUES as readonly (string | number)[], LAYOUT_DEFAULTS.grid) as WizardLayoutConfig["grid"],
    mobileCols: r.mobileCols === 2 || r.mobileCols === "2" ? 2 : 1,
    container: pick(r.container, LAYOUT_CONTAINER_VALUES, LAYOUT_DEFAULTS.container),
    radius: pick(r.radius, LAYOUT_RADIUS_VALUES, LAYOUT_DEFAULTS.radius),
  };
}

export function sanitizeItemDisplay(raw: unknown): ItemDisplay {
  const v = String(raw ?? "");
  return (DISPLAY_VALUES as readonly string[]).includes(v) ? (v as ItemDisplay) : "marquee";
}

export function sanitizeWizardConfig(raw: unknown): WizardConfig {
  const r = (raw ?? {}) as Record<string, unknown>;
  const d = wizardDefaults();
  return {
    themeId: typeof r.themeId === "string" ? r.themeId : d.themeId,
    assets: {
      logoWidth: Math.min(480, Math.max(64, Number((r.assets as Record<string, unknown>)?.logoWidth) || d.assets.logoWidth)),
      logo: sanitizeAssetRel((r.assets as Record<string, unknown>)?.logo),
      favicon: sanitizeAssetRel((r.assets as Record<string, unknown>)?.favicon),
      hero: sanitizeAssetRel((r.assets as Record<string, unknown>)?.hero),
      footer: sanitizeAssetRel((r.assets as Record<string, unknown>)?.footer),
    },
    colors: {
      mode: (r.colors as Record<string, unknown>)?.mode === "custom" ? "custom" : "preset",
      custom: sanitizePalette((r.colors as Record<string, unknown>)?.custom),
    },
    // effects ride the existing fx storage; sanitized by lib/storefront-playground at write time.
    effects: d.effects,
    display: sanitizeItemDisplay(r.display),
    layout: sanitizeLayout(r.layout),
  };
}

/* ── settings keys ─────────────────────────────────────────────────────────────────────────── */

export const WIZARD_CONFIG_KEY = "storefront_wizard_config";
/** Session cookie carrying the encoded wizard draft for the live-preview iframe. Set/cleared by
 * components/StorefrontPreview.tsx, read server-side by app/layout.tsx (cookies() works in the root
 * layout; searchParams does not). Dies with the browser — no persistent state anywhere. */
export const WIZPREVIEW_COOKIE = "wizpreview";
export const LAYOUT_KEYS = {
  header: "layout_header",
  grid: "layout_grid",
  mobileCols: "layout_mobile_cols",
  container: "layout_container",
  radius: "layout_radius",
} as const;
export const LOGO_WIDTH_KEY = "brand_logo_width";

/** CSS custom property values for the layout choices — applied as inline vars on <body>. */
export function layoutVars(layout: WizardLayoutConfig): Record<string, string> {
  return {
    "--site-container": { compact: "56rem", standard: "72rem", wide: "84rem" }[layout.container],
    "--card-radius": { sharp: "0px", rounded: "0.75rem", pill: "9999px" }[layout.radius],
    // Grid column counts (globals.css reads these on .news-grid / .product-grid).
    "--grid-mobile": String(layout.mobileCols),
    "--grid-desktop": layout.grid === "editorial" ? "3" : String(layout.grid),
  };
}

/* ── Live-preview transport (wizard preview frame → the REAL site) ───────────────────────────── */

/** What app/layout.tsx needs to render one draft variant of the storefront. Mirrors the published
 * shape exactly, and parseWizardPreview runs every field through the SAME validators a publish
 * uses — a preview can never drift from what publishing would produce. */
export interface WizardPreviewState {
  themeId: string;
  /** Step-2 draft assets — owner request 2026-12-29: EVERY choice must be visible in the concept in
   * realtime, so the logo/favicon/banner/footer picks AND the logo width ride the preview cookie too.
   * Rels are shape-checked here; consumers verify they exist on disk before rendering. Absent on old
   * cookies (optional) → published behaviour. */
  assets?: { width: number; logo: string; favicon: string; hero: string; footer: string };
  colors: { mode: "preset" | "custom"; custom: CustomPalette };
  effects: StorefrontFxConfig & { motionOff: boolean };
  display: ItemDisplay;
  layout: WizardLayoutConfig;
}

/** Compact URL-safe encoding of the draft config for <iframe src="/?wizpreview=…">. Browser branch
 * (btoa + TextEncoder) and server branch (Buffer base64url) — no polyfill assumptions on either side. */
export function encodeWizardPreview(config: WizardConfig): string {
  const json = JSON.stringify({
    t: config.themeId,
    a: { w: config.assets.logoWidth, g: config.assets.logo, f: config.assets.favicon, h: config.assets.hero, t: config.assets.footer },
    c: config.colors, e: config.effects, d: config.display, l: config.layout,
  });
  if (typeof btoa === "function" && typeof TextEncoder !== "undefined") {
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  return Buffer.from(json, "utf8").toString("base64url");
}

/** Decode + sanitise one wizpreview param. Garbage, over-length or non-JSON → null (the layout then
 * renders the published storefront). Values are clamped by the publish validators, never rejected. */
export function parseWizardPreview(raw: unknown): WizardPreviewState | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 4096) return null;
  let parsed: unknown;
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    let json: string;
    if (typeof Buffer !== "undefined") {
      json = Buffer.from(b64, "base64").toString("utf8");
    } else {
      const bin = atob(b64);
      json = new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
    }
    parsed = JSON.parse(json);
  } catch { return null; }
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Record<string, unknown>;
  const e = (p.e ?? {}) as Record<string, unknown>;
  // Effects ride FX_FIELDS → sanitizeFx is the single validation path (identical to a real publish).
  const rawFx: Record<string, string | undefined> = {};
  for (const f of FX_FIELDS) {
    const v = e[f.effect];
    rawFx[f.key] = typeof v === "string" || typeof v === "number" ? String(v) : undefined;
  }
  const effects = sanitizeFx(rawFx);
  effects.showcaseHero = e.showcaseHero === true || e.showcaseHero === "on"; // flag lives outside FX_FIELDS (fx_showcase_hero bridge)
  // Step-2 draft assets (`a`) — optional so pre-existing cookies keep working. Shape-only checks
  // here; server consumers verify each rel exists on disk (isBrandMediaRel) before rendering.
  const a = (p.a ?? {}) as Record<string, unknown>;
  const hasAssets = p.a !== undefined && typeof p.a === "object";
  return {
    themeId: typeof p.t === "string" ? p.t.toLowerCase() : "",
    assets: hasAssets ? {
      width: Math.min(480, Math.max(64, Number(a.w) || 160)),
      logo: sanitizeAssetRel(a.g), favicon: sanitizeAssetRel(a.f), hero: sanitizeAssetRel(a.h), footer: sanitizeAssetRel(a.t),
    } : undefined,
    colors: {
      mode: (p.c as Record<string, unknown>)?.mode === "custom" ? "custom" : "preset",
      custom: sanitizePalette((p.c as Record<string, unknown>)?.custom),
    },
    effects: { ...effects, motionOff: e.motionOff === true || e.motionOff === "on" },
    display: sanitizeItemDisplay(p.d),
    layout: sanitizeLayout(p.l),
  };
}
