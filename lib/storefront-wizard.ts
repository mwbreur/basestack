/**
 * Storefront Appearance Customizer — single clean config schema for the guided 5-step wizard
 * (Admin ▸ Settings ▸ Website-instellingen). Plain module: no "use client", no lib/db import,
 * so scripts and the admin UI can both validate against it without a server.
 *
 * The wizard edits LOCAL DRAFT state; publishing writes through to the EXISTING settings keys
 * (storefront_theme bridge, fx_* fields, theme_* overrides) plus the new layout_* keys below —
 * one source of truth, no parallel storage for values the public site already reads.
 */
import { FX_DEFAULTS, type StorefrontFxConfig } from "./storefront-playground";

/* ── Layout options (step 5) — new settings keys, consumed via <body> data attributes ─────── */

export const LAYOUT_HEADER_VALUES = ["split", "centered", "minimal"] as const;
export type LayoutHeader = (typeof LAYOUT_HEADER_VALUES)[number];

export const LAYOUT_GRID_VALUES = [2, 3, 4, "editorial"] as const;
export type LayoutGrid = (typeof LAYOUT_GRID_VALUES)[number];

export const LAYOUT_CONTAINER_VALUES = ["compact", "standard", "wide"] as const;
export type LayoutContainer = (typeof LAYOUT_CONTAINER_VALUES)[number];

export const LAYOUT_RADIUS_VALUES = ["sharp", "rounded", "pill"] as const;
export type LayoutRadius = (typeof LAYOUT_RADIUS_VALUES)[number];

/** Custom palette (step 3, custom tab) — the four owner-override keys that already have a
 * proven live path through app/layout.tsx inline <body> vars. */
export interface CustomPalette {
  ink: string;      // page background      → theme_ink    → --color-ink
  panel: string;    // card surface         → theme_panel  → --color-panel
  edge: string;     // borders              → theme_edge   → --color-edge
  volt: string;     // accent/links/focus   → theme_volt   → --color-volt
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
  assets: { logoWidth: number };         // step 2: uploads persist immediately via existing branding action; only width is draft state (brand_logo_width)
  colors: { mode: "preset" | "custom"; custom: CustomPalette };
  effects: StorefrontFxConfig & { motionOff: boolean };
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
    assets: { logoWidth: 160 },
    colors: { mode: "preset", custom: { ink: "#0b0b0d", panel: "#16161a", edge: "#27272e", volt: "#8b5cf6" } },
    effects: { ...FX_DEFAULTS, motionOff: false },
    layout: { ...LAYOUT_DEFAULTS },
  };
}

/* ── validators (never throw — garbage falls back to defaults) ────────────────────────────── */

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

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

export function sanitizeWizardConfig(raw: unknown): WizardConfig {
  const r = (raw ?? {}) as Record<string, unknown>;
  const d = wizardDefaults();
  return {
    themeId: typeof r.themeId === "string" ? r.themeId : d.themeId,
    assets: {
      logoWidth: Math.min(480, Math.max(64, Number((r.assets as Record<string, unknown>)?.logoWidth) || d.assets.logoWidth)),
    },
    colors: {
      mode: (r.colors as Record<string, unknown>)?.mode === "custom" ? "custom" : "preset",
      custom: sanitizePalette((r.colors as Record<string, unknown>)?.custom),
    },
    // effects ride the existing fx storage; sanitized by lib/storefront-playground at write time.
    effects: d.effects,
    layout: sanitizeLayout(r.layout),
  };
}

/* ── settings keys ─────────────────────────────────────────────────────────────────────────── */

export const WIZARD_CONFIG_KEY = "storefront_wizard_config";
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